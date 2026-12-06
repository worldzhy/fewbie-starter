import { describe, expect, it } from "vitest";
import { ApiError, AUTH_FAILURE_CODES, CODE_TO_KIND, classifyFailure } from "@/lib/api-client/failure";
import type { AuthFailureCode, SessionFailureKind } from "@/lib/api-client/failure";

/**
 * ADR-048 §3–§4: the wire code → SessionFailureKind map and the status-based
 * fallback. Pure functions, so this file needs no module reset.
 */
describe("ADR-048 classification", () => {
  it.each([
    [AUTH_FAILURE_CODES.Credential_Invalid, "request-error"],
    [AUTH_FAILURE_CODES.Credential_NotSet, "request-error"],
    [AUTH_FAILURE_CODES.Login_UserRateLimited, "request-error"],
    [AUTH_FAILURE_CODES.Login_IpRateLimited, "request-error"],
    [AUTH_FAILURE_CODES.ResetPassword_InvalidInput, "request-error"],
    [AUTH_FAILURE_CODES.ResetPassword_InvalidCode, "request-error"],
    [AUTH_FAILURE_CODES.Account_Closed, "account-blocked"],
    [AUTH_FAILURE_CODES.Account_Disabled, "account-blocked"],
    [AUTH_FAILURE_CODES.Account_Missing, "session-terminated"],
    [AUTH_FAILURE_CODES.Session_RefreshRejected, "session-terminated"],
    [AUTH_FAILURE_CODES.Session_AccessExpired, "access-expired"],
    [AUTH_FAILURE_CODES.Session_Revoked, "session-terminated"],
    [AUTH_FAILURE_CODES.Session_Missing, "session-terminated"],
    [AUTH_FAILURE_CODES.Request_RateLimited, "request-error"],
  ])("maps wire code %i to %s", (code, kind) => {
    expect(classifyFailure(400, code)).toBe(kind);
    expect(CODE_TO_KIND[code as AuthFailureCode]).toBe(kind);
  });

  it("classifies an uncoded response by status", () => {
    expect(classifyFailure(0)).toBe("network");
    expect(classifyFailure(503)).toBe("server-error");
    expect(classifyFailure(403)).toBe("permission-denied");
    expect(classifyFailure(401)).toBe("session-terminated");
    expect(classifyFailure(422)).toBe("unknown");
  });

  it("fails closed on a 401 whose code this build does not know", () => {
    expect(classifyFailure(401, 1999)).toBe("session-terminated");
  });

  it("exposes the kind on ApiError so consumers never read the status", () => {
    const kinds: SessionFailureKind[] = [
      new ApiError("denied", 403).kind,
      new ApiError("expired", 401, undefined, AUTH_FAILURE_CODES.Session_AccessExpired).kind,
      new ApiError("offline", 0).kind,
    ];
    expect(kinds).toEqual(["permission-denied", "access-expired", "network"]);
  });
});
