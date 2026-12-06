import { describe, expect, it } from "vitest";
import { isTrustedApiTarget } from "@/lib/api-client/protocol";

/**
 * R23-02 / R24-04: the bearer token may only be attached to our own API
 * origin, whatever shape the base URL takes.
 */
describe("isTrustedApiTarget (R24-04)", () => {
  it("treats a relative target under a relative base as our own origin", () => {
    // `/api` is the repo's dev base URL: `new URL(url, "/api")` throws, and a
    // thrown check used to drop the token on every request.
    expect(isTrustedApiTarget("/users", "/api")).toBe(true);
    expect(isTrustedApiTarget("/users", "/api/")).toBe(true);
  });

  it("rejects absolute and protocol-relative third-party targets", () => {
    expect(isTrustedApiTarget("https://evil.example.com/x", "/api")).toBe(false);
    expect(isTrustedApiTarget("//evil.example.com/x", "/api")).toBe(false);
  });

  it("rejects a base URL pointed off-site even when the request URL is relative", () => {
    expect(isTrustedApiTarget("/users", "https://evil.example.com")).toBe(false);
  });

  it("falls back to the page origin when no base URL is configured", () => {
    expect(isTrustedApiTarget("/users", "")).toBe(true);
    expect(isTrustedApiTarget("https://evil.example.com/x", "")).toBe(false);
  });
});
