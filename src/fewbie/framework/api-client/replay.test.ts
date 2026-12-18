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
 * R23-06: the raw-fetch transports (SSE) apply the same 401 policy as the
 * axios interceptor without going through it.
 */
describe("replayOnUnauthorized (R23-06)", () => {
  let replay: typeof import("@/lib/api-client/replay");
  let store: typeof import("@/lib/api-client/session-store");
  let axiosMock: MockAdapter;

  beforeEach(async () => {
    localStorage.clear();
    vi.resetModules();
    const axiosMod = await import("axios");
    replay = await import("@/lib/api-client/replay");
    store = await import("@/lib/api-client/session-store");
    axiosMock = new MockAdapter(axiosMod.default);
  });

  afterEach(() => {
    axiosMock.restore();
    localStorage.clear();
  });

  it("passes non-401 responses through untouched and never refreshes", async () => {
    const response = new Response("ok", { status: 200 });
    const replayFn = vi.fn();

    await expect(replay.replayOnUnauthorized(response, replayFn)).resolves.toBe(response);
    expect(replayFn).not.toHaveBeenCalled();
    expect(axiosMock.history.post.filter((r) => r.url === REFRESH_URL)).toHaveLength(0);
  });

  it("refreshes an expired access token and replays with the renewed token", async () => {
    store.setSession("expired-token");
    axiosMock.onPost(REFRESH_URL).reply(200, {
      code: 0,
      data: { token: "fresh-token", tokenExpiresInSeconds: 3600 },
    });
    const replayed = new Response("replayed", { status: 200 });
    const replayFn = vi.fn().mockResolvedValue(replayed);
    const expired = new Response(JSON.stringify({ code: 1103 }), { status: 401 });

    await expect(replay.replayOnUnauthorized(expired, replayFn)).resolves.toBe(replayed);
    expect(replayFn).toHaveBeenCalledWith("fresh-token");
    expect(store.getAccessToken()).toBe("fresh-token");
  });

  it("ends the session and returns the original response when the refresh credential is dead", async () => {
    store.setSession("expired-token");
    const onExpired = vi.fn();
    store.onSessionExpired(onExpired);
    axiosMock.onPost(REFRESH_URL).reply(200, { code: 0, data: {} });
    const original = new Response(JSON.stringify({ code: 1103 }), { status: 401 });
    const replayFn = vi.fn();

    await expect(replay.replayOnUnauthorized(original, replayFn)).resolves.toBe(original);
    expect(replayFn).not.toHaveBeenCalled();
    expect(store.getAccessToken()).toBe("");
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(onExpired).toHaveBeenCalledWith("session-terminated");
  });

  it("keeps the session and returns the original response on a transient refresh failure", async () => {
    store.setSession("expired-token");
    const onExpired = vi.fn();
    store.onSessionExpired(onExpired);
    axiosMock.onPost(REFRESH_URL).networkError();
    const original = new Response(JSON.stringify({ code: 1103 }), { status: 401 });
    const replayFn = vi.fn();

    await expect(replay.replayOnUnauthorized(original, replayFn)).resolves.toBe(original);
    expect(replayFn).not.toHaveBeenCalled();
    expect(store.getAccessToken()).toBe("expired-token");
    expect(onExpired).not.toHaveBeenCalled();
  });

  it("does not refresh a 401 that is not an expired access token (fail closed)", async () => {
    store.setSession("expired-token");
    const onExpired = vi.fn();
    store.onSessionExpired(onExpired);
    const replayFn = vi.fn();
    const revoked = new Response(JSON.stringify({ code: AUTH_FAILURE_CODES.Session_Revoked }), { status: 401 });

    await expect(replay.replayOnUnauthorized(revoked, replayFn)).resolves.toBe(revoked);
    expect(replayFn).not.toHaveBeenCalled();
    expect(axiosMock.history.post.filter((r) => r.url === REFRESH_URL)).toHaveLength(0);
    expect(store.getAccessToken()).toBe("");
    expect(onExpired).toHaveBeenCalledWith("session-terminated");
  });

  it("fails closed on a 401 whose body is not a newbie envelope", async () => {
    store.setSession("expired-token");
    const onExpired = vi.fn();
    store.onSessionExpired(onExpired);
    const replayFn = vi.fn();
    const gateway = new Response("<html>Unauthorized</html>", { status: 401 });

    await expect(replay.replayOnUnauthorized(gateway, replayFn)).resolves.toBe(gateway);
    expect(replayFn).not.toHaveBeenCalled();
    expect(onExpired).toHaveBeenCalledWith("session-terminated");
  });
});
