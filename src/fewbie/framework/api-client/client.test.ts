import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AxiosInstance } from "axios";
import MockAdapter from "axios-mock-adapter";
import { AUTH_FAILURE_CODES } from "@/lib/api-client/failure";
import { BASE_URL, REFRESH_PATH } from "@/lib/api-client/protocol";

/**
 * The exchange composes its URL from the host base path, so the mock has to
 * target the composed URL: a host that sets NEXT_PUBLIC_BASE_URL in the test
 * process environment would otherwise let a real request through.
 */
const REFRESH_URL = `${BASE_URL}${REFRESH_PATH}`;

/**
 * The axios transport contract:
 *   - Bearer header injection on every request, after the request gate has
 *     established or renewed the session (ADR-040, ADR-050)
 *   - 401 silent refresh + replay, with a recursion guard on /auth/*
 *   - envelope unwrapping ({ code, data } -> data)
 *   - one failure channel for every failed request
 *
 * The client holds module-level singleton state (the `api` axios instance,
 * its interceptors, the in-flight refresh promise), so each test gets a fresh
 * module instance via vi.resetModules().
 */
describe("api-client transport", () => {
  let mod: typeof import("@/lib/api-client/index");
  let api: AxiosInstance;
  let mock: MockAdapter;
  // The refresh exchange uses the default axios instance (not `api`), so the
  // refresh endpoint must be mocked on the default instance too.
  let axiosMock: MockAdapter;

  beforeEach(async () => {
    localStorage.clear();
    vi.resetModules();
    const axiosMod = await import("axios");
    mod = await import("@/lib/api-client/index");
    api = mod.api;
    mock = new MockAdapter(api);
    axiosMock = new MockAdapter(axiosMod.default);
  });

  afterEach(() => {
    mock.restore();
    axiosMock.restore();
    localStorage.clear();
  });

  describe("request timeout", () => {
    it("caps business requests with the API timeout (R5-P2-13)", () => {
      expect(api.defaults.timeout).toBe(15_000);
    });
  });

  describe("request authorization", () => {
    it("injects the Bearer token when a session exists", async () => {
      mod.setSession("tok-abc");
      mock.onGet("/resource").reply(200, { code: 0, data: { ok: true } });

      await mod.apiClient.get("/resource");

      const lastReq = mock.history.get[0];
      expect(lastReq.headers?.Authorization).toBe("Bearer tok-abc");
    });

    it("bootstraps the cold-start session before the first business request", async () => {
      // ADR-040 decision 2: a request fired before the session exchange settles
      // must not leave without a token — a token-less 401 is terminal under
      // ADR-048, so the race would end a healthy session.
      axiosMock.onPost(REFRESH_URL).reply(200, {
        code: 0,
        data: { token: "cold-start-token", tokenExpiresInSeconds: 600 },
      });
      mock.onGet("/resource").reply(200, { code: 0, data: { ok: true } });

      await mod.apiClient.get("/resource");

      const request = mock.history.get[0];
      expect(request.headers?.Authorization).toBe("Bearer cold-start-token");
    });

    it("does not bootstrap for the login flow endpoints", async () => {
      mock.onPost("/auth/login-by-password").reply(201, { code: 0, data: { token: "tok" } });

      await mod.apiClient.post("/auth/login-by-password", { account: "a", password: "b" });

      expect([...axiosMock.history.get, ...axiosMock.history.post].filter((r) => r.url === REFRESH_URL)).toHaveLength(
        0,
      );
    });

    it("omits Authorization when the cold-start exchange finds no session", async () => {
      // A 2xx without a token means the refresh cookie is gone: the request
      // still goes out (read-only or login-page surfaces) but unauthenticated.
      axiosMock.onPost(REFRESH_URL).reply(200, { code: 0, data: {} });
      mock.onGet("/resource").reply(200, { code: 0, data: { ok: true } });

      await mod.apiClient.get("/resource");

      const lastReq = mock.history.get[0];
      expect(lastReq.headers?.Authorization).toBeUndefined();
    });
  });

  describe("envelope unwrapping", () => {
    it("resolves to the data payload of a newbie envelope", async () => {
      mock.onGet("/resource").reply(200, { code: 0, data: { value: 42 } });
      await expect(mod.apiClient.get("/resource")).resolves.toEqual({ value: 42 });
    });

    it("passes through non-envelope bodies unchanged", async () => {
      mock.onGet("/raw").reply(200, "plain-text");
      await expect(mod.apiClient.get("/raw")).resolves.toBe("plain-text");
    });
  });

  describe("401 silent refresh + replay", () => {
    it("refreshes the token and replays the original request with the new token", async () => {
      mod.setSession("expired-token");

      // First call to /resource returns 401; refresh returns a new token;
      // the replayed request then succeeds.
      mock
        .onGet("/resource")
        .replyOnce(401, { code: 1103, error: { message: "Access token expired" } })
        .onGet("/resource")
        .reply(200, { code: 0, data: { ok: true } });

      axiosMock.onPost(REFRESH_URL).reply(200, {
        code: 0,
        data: { token: "fresh-token", tokenExpiresInSeconds: 3600 },
      });

      const result = await mod.apiClient.get("/resource");

      expect(result).toEqual({ ok: true });
      // The session now holds the refreshed token.
      expect(mod.getAccessToken()).toBe("fresh-token");
      // The replayed request carried the new Bearer token.
      const replayed = mock.history.get.find(
        (r) => r.url === "/resource" && r.headers?.Authorization === "Bearer fresh-token",
      );
      expect(replayed).toBeDefined();
    });

    it("clears the session and fires the expired handler when refresh yields no token", async () => {
      mod.setSession("expired-token");
      const onExpired = vi.fn();
      mod.onSessionExpired(onExpired);

      mock.onGet("/resource").reply(401, { code: 1103, error: { message: "Access token expired" } });
      axiosMock.onPost(REFRESH_URL).reply(200, { code: 0, data: {} });

      await expect(mod.apiClient.get("/resource")).rejects.toMatchObject({ status: 401 });

      expect(mod.getAccessToken()).toBe("");
      expect(onExpired).toHaveBeenCalledTimes(1);
    });

    it("does NOT trigger a refresh for requests under /auth/* (recursion guard)", async () => {
      mod.setSession("some-token");
      const onExpired = vi.fn();
      mod.onSessionExpired(onExpired);

      mock.onPost("/auth/login").reply(401, { code: 401, error: { message: "bad credentials" } });

      await expect(mod.apiClient.post("/auth/login")).rejects.toMatchObject({ status: 401 });

      // No refresh call was issued, and the session was left untouched.
      expect([...axiosMock.history.get, ...axiosMock.history.post].filter((r) => r.url === REFRESH_URL)).toHaveLength(
        0,
      );
      expect(mod.getAccessToken()).toBe("some-token");
      expect(onExpired).not.toHaveBeenCalled();
    });

    it("surfaces the failure and keeps the session when the replay still 401s (R22-04)", async () => {
      mod.setSession("expired-token");
      const onExpired = vi.fn();
      mod.onSessionExpired(onExpired);
      const onFailure = vi.fn();
      mod.onError(onFailure);

      // Every call to /resource returns 401, even with the renewed token.
      mock.onGet("/resource").reply(401, { code: 1103, error: { message: "Access token expired" } });
      axiosMock.onPost(REFRESH_URL).reply(200, {
        code: 0,
        data: { token: "fresh-token", tokenExpiresInSeconds: 3600 },
      });

      await expect(mod.apiClient.get("/resource")).rejects.toMatchObject({ status: 401 });

      // The renewed session survives; only the toast fires.
      expect(mod.getAccessToken()).toBe("fresh-token");
      expect(onExpired).not.toHaveBeenCalled();
      expect(onFailure).toHaveBeenCalledTimes(1);
    });

    it("keeps the session and reports the failure when the refresh exchange fails transiently (R22-05)", async () => {
      mod.setSession("expired-token");
      const onExpired = vi.fn();
      mod.onSessionExpired(onExpired);
      const onFailure = vi.fn();
      mod.onError(onFailure);

      mock.onGet("/resource").reply(401, { code: 1103, error: { message: "Access token expired" } });
      // Offline/timeout/5xx is not a dead refresh cookie.
      axiosMock.onPost(REFRESH_URL).networkError();

      await expect(mod.apiClient.get("/resource")).rejects.toMatchObject({ status: 401 });

      expect(mod.getAccessToken()).toBe("expired-token");
      expect(onExpired).not.toHaveBeenCalled();
      expect(onFailure).toHaveBeenCalledTimes(1);
    });
  });

  describe("session-end toast suppression", () => {
    it("skips the toast for the request whose refresh exchange failed", async () => {
      mod.setSession("expired-token");
      mod.onSessionExpired(vi.fn());
      const onFailure = vi.fn();
      mod.onError(onFailure);

      mock.onGet("/resource").reply(401, { code: 1103, error: { message: "Access token expired" } });
      axiosMock.onPost(REFRESH_URL).reply(200, { code: 0, data: {} });

      await expect(mod.apiClient.get("/resource")).rejects.toMatchObject({ status: 401 });

      expect(mod.getAccessToken()).toBe("");
      expect(onFailure).not.toHaveBeenCalled();
    });

    it("still reports a login rejected after the session ended (R21-01)", async () => {
      mod.setSession("expired-token");
      mod.onSessionExpired(vi.fn());
      const onFailure = vi.fn();
      mod.onError(onFailure);

      // A request racing a logout drains the refresh cookie and ends the session.
      mock.onGet("/resource").reply(401, { code: 1103, error: { message: "Access token expired" } });
      axiosMock.onPost(REFRESH_URL).reply(200, { code: 0, data: {} });
      await expect(mod.apiClient.get("/resource")).rejects.toMatchObject({ status: 401 });

      // The user is now on the login page and submits wrong credentials.
      mock
        .onPost("/auth/login-by-password")
        .reply(400, { code: 1001, error: { message: "Invalid combination of account and password" } });

      await expect(
        mod.apiClient.post("/auth/login-by-password", { account: "a", password: "b" }),
      ).rejects.toMatchObject({
        status: 400,
      });

      // This request never entered the refresh chain, so its failure is the
      // user's own and must reach the toast layer.
      expect(onFailure).toHaveBeenCalledTimes(1);
      expect(onFailure.mock.calls[0][0]).toMatchObject({
        status: 400,
        message: "Invalid combination of account and password",
      });
    });

    it("does not suppress anything when the refresh succeeds and the replay recovers", async () => {
      mod.setSession("expired-token");
      const onFailure = vi.fn();
      mod.onError(onFailure);

      mock
        .onGet("/resource")
        .replyOnce(401, { code: 1103, error: { message: "Access token expired" } })
        .onGet("/resource")
        .reply(200, { code: 0, data: { ok: true } });
      axiosMock.onPost(REFRESH_URL).reply(200, {
        code: 0,
        data: { token: "fresh-token", tokenExpiresInSeconds: 3600 },
      });

      await expect(mod.apiClient.get("/resource")).resolves.toEqual({ ok: true });
      expect(onFailure).not.toHaveBeenCalled();
      expect(mod.getAccessToken()).toBe("fresh-token");
    });
  });

  describe("cross-origin token leak guard (R23-02)", () => {
    it("does not attach the Bearer token to absolute third-party URLs", async () => {
      mod.setSession("tok-abc");
      mock.onGet("https://evil.example.com/x").reply(200, { code: 0, data: { ok: true } });

      await mod.apiClient.get("https://evil.example.com/x");

      expect(mock.history.get[0].headers?.Authorization).toBeUndefined();
    });

    it("still attaches the token to absolute URLs of our own origin", async () => {
      mod.setSession("tok-abc");
      const url = `${window.location.origin}/resource`;
      mock.onGet(url).reply(200, { code: 0, data: { ok: true } });

      await mod.apiClient.get(url);

      expect(mock.history.get[0].headers?.Authorization).toBe("Bearer tok-abc");
    });
  });

  describe("configured API origin (R24-04)", () => {
    /** Load the client with NEXT_PUBLIC_BASE_URL inlined, as the browser build does. */
    const loadWithBase = async (baseUrl: string) => {
      vi.stubEnv("NEXT_PUBLIC_BASE_URL", baseUrl);
      vi.resetModules();
      const fresh = await import("@/lib/api-client/index");
      const freshMock = new MockAdapter(fresh.api);
      freshMock.onAny().reply(200, { code: 0, data: { ok: true } });
      fresh.setSession("tok-abc");
      return { fresh, freshMock };
    };

    it("sends the token to an absolute API origin configured through the env", async () => {
      const { fresh, freshMock } = await loadWithBase("https://api.example.com");
      try {
        expect(fresh.isTrustedApiTarget("/users", "https://api.example.com")).toBe(true);
        expect(fresh.isTrustedApiTarget("https://evil.example.com/x", "https://api.example.com")).toBe(false);

        await fresh.apiClient.get("/resource");

        expect(freshMock.history.get[0].headers?.Authorization).toBe("Bearer tok-abc");
      } finally {
        freshMock.restore();
        vi.unstubAllEnvs();
      }
    });

    it("keeps sending the token when NEXT_PUBLIC_BASE_URL is a relative path", async () => {
      const { fresh, freshMock } = await loadWithBase("/api");
      try {
        await fresh.apiClient.get("/resource");

        expect(freshMock.history.get[0].headers?.Authorization).toBe("Bearer tok-abc");
      } finally {
        freshMock.restore();
        vi.unstubAllEnvs();
      }
    });
  });

  describe("error handler fan-out (R27-01)", () => {
    it("notifies every subscriber instead of replacing the previous one", async () => {
      const first = vi.fn();
      const second = vi.fn();
      mod.onError(first);
      mod.onError(second);

      mock.onGet("/resource").reply(400, { code: 400, error: { message: "bad request" } });

      await expect(mod.apiClient.get("/resource")).rejects.toMatchObject({ status: 400 });
      expect(first).toHaveBeenCalledTimes(1);
      expect(second).toHaveBeenCalledTimes(1);
      expect(second.mock.calls[0][0]).toMatchObject({ status: 400, message: "bad request" });
    });

    it("stops notifying a handler after it unsubscribes", async () => {
      const handler = vi.fn();
      const unsubscribe = mod.onError(handler);
      unsubscribe();

      mock.onGet("/resource").reply(400, { code: 400, error: { message: "bad request" } });

      await expect(mod.apiClient.get("/resource")).rejects.toMatchObject({ status: 400 });
      expect(handler).not.toHaveBeenCalled();
    });

    it("replays a failure raised before the first subscriber registered", async () => {
      // No listener yet: the failure must not be dropped on the floor.
      mock.onGet("/resource").reply(400, { code: 400, error: { message: "early failure" } });
      await expect(mod.apiClient.get("/resource")).rejects.toMatchObject({ status: 400 });

      const handler = vi.fn();
      mod.onError(handler);

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0]).toMatchObject({ status: 400, message: "early failure" });
    });

    it("buffers at most the five latest pre-subscription failures", async () => {
      mock.onGet(/\/r\d+/).reply((config) => [400, { code: 400, error: { message: config.url } }]);

      for (let i = 0; i < 7; i += 1) {
        await expect(mod.apiClient.get(`/r${i}`)).rejects.toMatchObject({ status: 400 });
      }

      const handler = vi.fn();
      mod.onError(handler);

      expect(handler).toHaveBeenCalledTimes(5);
      // The oldest two were evicted; the newest five survive in order.
      expect(handler.mock.calls.map((call) => call[0].message)).toEqual(["/r2", "/r3", "/r4", "/r5", "/r6"]);
    });
  });

  describe("ADR-048 classification in the response chain", () => {
    it("refreshes only an expired access token", async () => {
      mod.setSession("expired-token");
      axiosMock.onPost(REFRESH_URL).reply(200, {
        code: 0,
        data: { token: "fresh-token", tokenExpiresInSeconds: 3600 },
      });
      mock
        .onGet("/resource")
        .replyOnce(401, { code: AUTH_FAILURE_CODES.Session_AccessExpired })
        .onGet("/resource")
        .reply(200, { code: 0, data: { ok: true } });

      await expect(mod.apiClient.get("/resource")).resolves.toEqual({ ok: true });
      expect(mod.getAccessToken()).toBe("fresh-token");
    });

    it("ends the session on a revoked-session 401 without refreshing", async () => {
      mod.setSession("expired-token");
      const onExpired = vi.fn();
      mod.onSessionExpired(onExpired);

      mock.onGet("/resource").reply(401, { code: AUTH_FAILURE_CODES.Session_Revoked });

      await expect(mod.apiClient.get("/resource")).rejects.toMatchObject({
        status: 401,
        kind: "session-terminated",
      });
      expect([...axiosMock.history.get, ...axiosMock.history.post].filter((r) => r.url === REFRESH_URL)).toHaveLength(
        0,
      );
      expect(mod.getAccessToken()).toBe("");
      expect(onExpired).toHaveBeenCalledWith("session-terminated");
    });

    it("ends the session on an unknown 401 code without refreshing (fail closed)", async () => {
      mod.setSession("expired-token");
      const onExpired = vi.fn();
      mod.onSessionExpired(onExpired);

      mock.onGet("/resource").reply(401, { code: 1999 });

      await expect(mod.apiClient.get("/resource")).rejects.toMatchObject({
        status: 401,
        kind: "session-terminated",
      });
      expect([...axiosMock.history.get, ...axiosMock.history.post].filter((r) => r.url === REFRESH_URL)).toHaveLength(
        0,
      );
      expect(onExpired).toHaveBeenCalledWith("session-terminated");
    });

    it("reports a disabled account as account-blocked and redirects with the notice", async () => {
      mod.setSession("expired-token");
      const onExpired = vi.fn();
      mod.onSessionExpired(onExpired);
      const onFailure = vi.fn();
      mod.onError(onFailure);

      mock.onGet("/resource").reply(403, { code: AUTH_FAILURE_CODES.Account_Disabled });

      await expect(mod.apiClient.get("/resource")).rejects.toMatchObject({ status: 403, kind: "account-blocked" });
      expect(mod.getAccessToken()).toBe("");
      expect(onExpired).toHaveBeenCalledWith("account-blocked");
      // The login page owns this notice; a toast on top of it is noise.
      expect(onFailure).not.toHaveBeenCalled();
    });

    it("keeps the session for an uncoded 403 and reports permission-denied", async () => {
      mod.setSession("live-token");
      const onExpired = vi.fn();
      mod.onSessionExpired(onExpired);
      const onFailure = vi.fn();
      mod.onError(onFailure);

      mock.onGet("/resource").reply(403, { message: "Forbidden" });

      await expect(mod.apiClient.get("/resource")).rejects.toMatchObject({
        status: 403,
        kind: "permission-denied",
      });
      expect(mod.getAccessToken()).toBe("live-token");
      expect(onExpired).not.toHaveBeenCalled();
      expect(onFailure).toHaveBeenCalledTimes(1);
    });
  });
});
