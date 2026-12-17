import { describe, expect, it } from "vitest";

import { isSafeExternalUrl, isSafeInternalPath } from "./safe-path";

describe("isSafeInternalPath", () => {
  it.each(["/projects", "/projects/abc?tab=runs", "/developer-evaluation?tab=criteria#periods", "/"])(
    "accepts the same-origin path %s",
    (path) => {
      expect(isSafeInternalPath(path)).toBe(true);
    },
  );

  it.each([
    "//evil.com",
    "//evil.com/path",
    "/\\evil.com",
    "/projects\\evil.com",
    "https://evil.com",
    "http://evil.com/path",
    "javascript:alert(1)",
    "evil.com",
    "",
    "/\n/evil.com",
    "/\t/evil.com",
    "/\r/evil.com",
    "/projects\n",
    "/projects\u007f",
  ])("rejects %s", (path) => {
    expect(isSafeInternalPath(path)).toBe(false);
  });

  it.each([null, undefined])("rejects %s", (path) => {
    expect(isSafeInternalPath(path)).toBe(false);
  });

  it("accepts a path at the length cap and rejects one past it", () => {
    expect(isSafeInternalPath(`/${"a".repeat(2047)}`)).toBe(true);
    expect(isSafeInternalPath(`/${"a".repeat(2048)}`)).toBe(false);
  });

  it("rejects a newline form that URL parsing would normalize off-site", () => {
    expect(new URL("/\n/evil.com", "https://example.com").origin).toBe("https://evil.com");
    expect(isSafeInternalPath("/\n/evil.com")).toBe(false);
  });
});

describe("isSafeExternalUrl", () => {
  it.each(["https://example.com", "http://example.com/path?q=1"])("accepts %s", (url) => {
    expect(isSafeExternalUrl(url)).toBe(true);
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,unsafe",
    "file:///etc/passwd",
    "/relative",
    "not a URL",
    "",
    null,
    undefined,
  ])("rejects %s", (url) => {
    expect(isSafeExternalUrl(url)).toBe(false);
  });
});
