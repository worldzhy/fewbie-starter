import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ADR-040: the access token lives in module memory only; the retired
 * localStorage keys are scrubbed, never written.
 */
describe("session store (ADR-040: memory only)", () => {
  let mod: typeof import("@/lib/api-client/session-store");

  beforeEach(async () => {
    localStorage.clear();
    vi.resetModules();
    mod = await import("@/lib/api-client/session-store");
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("keeps the token in memory and returns it", () => {
    mod.setSession("tok-123");
    expect(mod.getAccessToken()).toBe("tok-123");
  });

  it("never writes the token or its expiry to localStorage", () => {
    mod.setSession("tok-123", 60);
    expect(localStorage.getItem("access-token")).toBeNull();
    expect(localStorage.getItem("access-token-expires-at")).toBeNull();
  });

  it("scrubs legacy localStorage keys when the module loads", async () => {
    localStorage.setItem("access-token", "legacy-token");
    localStorage.setItem("access-token-expires-at", "123");

    // The origin of the scrub is module init: older sessions left the keys
    // behind before this page loaded, so re-import is the realistic path.
    vi.resetModules();
    await import("@/lib/api-client/session-store");

    expect(localStorage.getItem("access-token")).toBeNull();
    expect(localStorage.getItem("access-token-expires-at")).toBeNull();
  });

  it("tracks the token expiry and drops it on clear", () => {
    mod.setSession("tok-123", 60);
    expect(mod.getAccessTokenExpiresAt()).toBeGreaterThan(Date.now());

    mod.clearSession();
    expect(mod.getAccessToken()).toBe("");
    expect(mod.getAccessTokenExpiresAt()).toBe(0);
    expect(localStorage.getItem("access-token")).toBeNull();
    expect(localStorage.getItem("access-token-expires-at")).toBeNull();
  });

  it("ends the session idempotently: one notification, token dropped", () => {
    const onExpired = vi.fn();
    mod.onSessionExpired(onExpired);
    mod.setSession("tok-123", 60);

    mod.endSession("session-terminated");
    mod.endSession("session-terminated");

    expect(mod.getAccessToken()).toBe("");
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(onExpired).toHaveBeenCalledWith("session-terminated");
  });

  it("re-arms the session-end notification on a new session", () => {
    const onExpired = vi.fn();
    mod.onSessionExpired(onExpired);

    mod.setSession("first", 60);
    mod.endSession("session-terminated");
    mod.setSession("second", 60);
    mod.endSession("session-terminated");

    expect(onExpired).toHaveBeenCalledTimes(2);
  });
});
