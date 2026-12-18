import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
 * The refresh exchange and the request gate: cold-start bootstrap, single
 * flight, and "give me a token that is still fresh" (ADR-040, ADR-049,
 * ADR-050 decisions 4–9).
 */
describe("refresh exchange", () => {
  let refresh: typeof import("@/lib/api-client/refresh-exchange");
  let store: typeof import("@/lib/api-client/session-store");
  // requestRefreshOnce uses the default axios instance (not the configured
  // `api` one), so the refresh endpoint is mocked there.
  let axiosMock: MockAdapter;

  beforeEach(async () => {
    localStorage.clear();
    vi.resetModules();
    const axiosMod = await import("axios");
    refresh = await import("@/lib/api-client/refresh-exchange");
    store = await import("@/lib/api-client/session-store");
    axiosMock = new MockAdapter(axiosMod.default);
  });

  afterEach(() => {
    // Abort any detached retry chain the test started (ADR-055).
    store.clearSession();
    axiosMock.restore();
    localStorage.clear();
  });

  describe("bootstrapSession (ADR-040)", () => {
    it("exchanges the httpOnly refresh cookie for a token on a cold start", async () => {
      axiosMock.onPost(REFRESH_URL).reply(200, {
        code: 0,
        data: { token: "boot-token", tokenExpiresInSeconds: 600 },
      });

      await expect(refresh.bootstrapSession()).resolves.toEqual({ status: "authenticated", token: "boot-token" });
      expect(store.getAccessToken()).toBe("boot-token");
    });

    it("reuses the in-memory token without another refresh round-trip", async () => {
      store.setSession("already-token");

      await expect(refresh.bootstrapSession()).resolves.toEqual({ status: "authenticated", token: "already-token" });
      expect(axiosMock.history.post.filter((r) => r.url === REFRESH_URL)).toHaveLength(0);
    });

    it("reports anonymous when the refresh credential is dead", async () => {
      // A 2xx without a token means the cookie is gone; a 401 would trigger
      // the retry delay path instead.
      axiosMock.onPost(REFRESH_URL).reply(200, { code: 0, data: {} });

      await expect(refresh.bootstrapSession()).resolves.toEqual({ status: "anonymous" });
      expect(store.getAccessToken()).toBe("");
    });

    it("resolves an anonymous 401 cold start in one round trip (no retry)", async () => {
      axiosMock.onPost(REFRESH_URL).reply(401, {
        code: AUTH_FAILURE_CODES.Session_RefreshRejected,
      });

      await expect(refresh.bootstrapSession()).resolves.toEqual({ status: "anonymous" });
      // No other tab could have rotated the cookie for a first load, so the
      // probe must not sleep through the cross-tab retry delay.
      expect(axiosMock.history.post.filter((r) => r.url === REFRESH_URL)).toHaveLength(1);
    });

    it("retries once and reports unavailable while the backend stays unreachable (R22-05)", async () => {
      axiosMock.onPost(REFRESH_URL).networkError();

      await expect(refresh.bootstrapSession()).resolves.toEqual({ status: "unavailable" });
      // One attempt plus the single retry: an offline cold start must not be
      // turned into a logout, and must not wait indefinitely either.
      expect(axiosMock.history.post.filter((r) => r.url === REFRESH_URL)).toHaveLength(2);
      expect(store.getAccessToken()).toBe("");
    });

    it("recovers from a momentary network drop on the retry", async () => {
      axiosMock
        .onPost(REFRESH_URL)
        .networkErrorOnce()
        .onPost(REFRESH_URL)
        .reply(200, { code: 0, data: { token: "recovered-token", tokenExpiresInSeconds: 600 } });

      await expect(refresh.bootstrapSession()).resolves.toEqual({
        status: "authenticated",
        token: "recovered-token",
      });
      expect(store.getAccessToken()).toBe("recovered-token");
    });

    it("reports anonymous when the retry is explicitly rejected", async () => {
      // 400 rather than 401: both are definitive, and 400 skips the cross-tab
      // retry delay inside the refresh exchange.
      axiosMock
        .onPost(REFRESH_URL)
        .networkErrorOnce()
        .onPost(REFRESH_URL)
        .reply(400, { code: 400, error: { message: "no refresh token" } });

      await expect(refresh.bootstrapSession()).resolves.toEqual({ status: "anonymous" });
      expect(store.getAccessToken()).toBe("");
    });

    it("reports a dead refresh credential as a blocked account on a cold start", async () => {
      axiosMock.onPost(REFRESH_URL).reply(403, { code: AUTH_FAILURE_CODES.Account_Disabled });

      await expect(refresh.bootstrapSession()).resolves.toEqual({ status: "blocked" });
    });
  });

  describe("single-flight refresh (ADR-049)", () => {
    it("concurrent callers share one round-trip", async () => {
      store.setSession("stale-token", 3600);

      axiosMock.onPost(REFRESH_URL).replyOnce(200, {
        code: 0,
        data: { token: "t1", tokenExpiresInSeconds: 3600 },
      });

      const [first, second] = await Promise.all([refresh.refreshAccessToken(), refresh.refreshAccessToken()]);

      expect(first).toMatchObject({ token: "t1", sessionOver: false });
      expect(second).toMatchObject({ token: "t1", sessionOver: false });
      expect(axiosMock.history.post.filter((r) => r.url === REFRESH_URL)).toHaveLength(1);
      expect(store.getAccessToken()).toBe("t1");
    });
  });

  describe("ensureFreshToken (ADR-050 request gate)", () => {
    const refreshCalls = () => axiosMock.history.post.filter((r) => r.url === REFRESH_URL).length;

    it("renews a token that is inside the expiry margin", async () => {
      // 30s of remaining life is inside the 60s margin.
      store.setSession("stale-token", 30);
      axiosMock.onPost(REFRESH_URL).reply(200, {
        code: 0,
        data: { token: "fresh-token", tokenExpiresInSeconds: 600 },
      });

      await expect(refresh.ensureFreshToken()).resolves.toBe("fresh-token");
      expect(refreshCalls()).toBe(1);
    });

    it("leaves a token with plenty of life alone", async () => {
      store.setSession("live-token", 600);

      await expect(refresh.ensureFreshToken()).resolves.toBe("live-token");
      expect(refreshCalls()).toBe(0);
    });

    it("does not refresh a token whose expiry the backend did not report", async () => {
      // expiresAt === 0: a passive 401 is safer than guessing (decision 6).
      store.setSession("unknown-expiry-token");

      await expect(refresh.ensureFreshToken()).resolves.toBe("unknown-expiry-token");
      expect(refreshCalls()).toBe(0);
    });

    it("returns the stale token without refreshing again during the failure cooldown", async () => {
      store.setSession("stale-token", 30);
      axiosMock.onPost(REFRESH_URL).networkError();

      // First call pays one failed attempt and hands the old token back so the
      // request still leaves (decision 5 / decision 7).
      await expect(refresh.ensureFreshToken()).resolves.toBe("stale-token");
      expect(refreshCalls()).toBe(1);

      await expect(refresh.ensureFreshToken()).resolves.toBe("stale-token");
      expect(refreshCalls()).toBe(1);
    });

    it("ends the session when the gate refresh is definitively rejected", async () => {
      store.setSession("stale-token", 30);
      const onExpired = vi.fn();
      store.onSessionExpired(onExpired);
      axiosMock.onPost(REFRESH_URL).reply(400, { code: 400, error: { message: "no refresh token" } });

      await expect(refresh.ensureFreshToken()).resolves.toBe("");
      expect(onExpired).toHaveBeenCalledWith("session-terminated");
    });

    it("repairs the cookie in the background without holding the request (ADR-055)", async () => {
      vi.useFakeTimers();
      try {
        store.setSession("stale-token", 30);
        axiosMock
          .onPost(REFRESH_URL)
          .networkErrorOnce()
          .onPost(REFRESH_URL)
          .reply(200, { code: 0, data: { token: "repaired-token", tokenExpiresInSeconds: 600 } });

        // The request leaves immediately with the token it already had.
        await expect(refresh.ensureFreshToken()).resolves.toBe("stale-token");
        expect(store.getAccessToken()).toBe("stale-token");

        // The detached retry then repairs the browser's cookie.
        await vi.advanceTimersByTimeAsync(2_000);
        expect(store.getAccessToken()).toBe("repaired-token");
      } finally {
        vi.useRealTimers();
      }
    });

    it("abandons the background retry once the session ends (ADR-055)", async () => {
      vi.useFakeTimers();
      try {
        store.setSession("stale-token", 30);
        axiosMock.onPost(REFRESH_URL).networkError();

        await expect(refresh.ensureFreshToken()).resolves.toBe("stale-token");
        const attempts = refreshCalls();
        expect(attempts).toBe(1);

        store.clearSession();
        await vi.advanceTimersByTimeAsync(10_000);

        expect(refreshCalls()).toBe(attempts);
        expect(store.getAccessToken()).toBe("");
      } finally {
        vi.useRealTimers();
      }
    });

    it("keeps the passive refresh available while the retry chain sleeps (ADR-055)", async () => {
      vi.useFakeTimers();
      try {
        store.setSession("stale-token", 30);
        axiosMock
          .onPost(REFRESH_URL)
          .networkErrorOnce()
          .onPost(REFRESH_URL)
          .reply(200, { code: 0, data: { token: "passive-token", tokenExpiresInSeconds: 600 } });

        await expect(refresh.ensureFreshToken()).resolves.toBe("stale-token");

        // The 401 path must not queue behind the sleeping chain: it does not
        // share `refreshPromise` with it.
        await expect(refresh.refreshAccessToken()).resolves.toMatchObject({ token: "passive-token" });
        expect(store.getAccessToken()).toBe("passive-token");
      } finally {
        vi.useRealTimers();
      }
    });

    it("ends the session when a background retry is definitively rejected (ADR-055)", async () => {
      vi.useFakeTimers();
      try {
        store.setSession("stale-token", 30);
        const onExpired = vi.fn();
        store.onSessionExpired(onExpired);
        axiosMock
          .onPost(REFRESH_URL)
          .networkErrorOnce()
          .onPost(REFRESH_URL)
          .reply(401, { code: AUTH_FAILURE_CODES.Session_RefreshRejected });

        await expect(refresh.ensureFreshToken()).resolves.toBe("stale-token");
        // 2s before the retry, plus the exchange's own 1.5s 401 retry gap.
        await vi.advanceTimersByTimeAsync(4_000);

        expect(onExpired).toHaveBeenCalledWith("session-terminated");
        expect(store.getAccessToken()).toBe("");
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
