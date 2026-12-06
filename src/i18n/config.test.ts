import assert from "node:assert/strict";
import { test, vi } from "vitest";

import requestConfig from "../fewbie/i18n/config";

/**
 * The request config reads the locale cookie through `next/headers` and is
 * registered through `next-intl/server`; both are mocked so the callback runs
 * without a Next request scope. The cookie value stays mutable per test.
 *
 * This is a host integration test: it asserts the host message namespace loads
 * alongside the framework one, so it lives outside the framework-owned
 * `src/fewbie/i18n/` surface (ADR-070 D3).
 */
const cookies = vi.hoisted(() => ({
  locale: undefined as string | undefined,
  timeZone: undefined as string | undefined,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      if (name === "NEXT_LOCALE" && cookies.locale) return { value: cookies.locale };
      if (name === "NEXT_TIMEZONE" && cookies.timeZone) return { value: cookies.timeZone };
      return undefined;
    },
  }),
}));

vi.mock("next-intl/server", () => ({
  getRequestConfig: (config: unknown) => config,
}));

// The routing helpers import `next/navigation`, which Vite cannot resolve from
// next-intl's ESM build. Only the request config is under test here.
vi.mock("next-intl/navigation", () => ({
  createNavigation: () => ({
    Link: () => null,
    redirect: () => undefined,
    usePathname: () => "/",
    useRouter: () => ({}),
    getPathname: () => "/",
  }),
}));

interface RequestConfig {
  locale: string;
  timeZone: string;
  messages: Record<string, unknown> & { framework: Record<string, unknown> };
}

type RequestConfigFn = (params: { requestLocale: Promise<string | undefined> }) => Promise<RequestConfig>;

const requestConfigFn = requestConfig as unknown as RequestConfigFn;

test("the requested locale wins over the cookie", async () => {
  cookies.locale = "zh";
  const { locale } = await requestConfigFn({ requestLocale: Promise.resolve("en") });
  assert.equal(locale, "en");
});

test("an unsupported requested locale falls back to the cookie", async () => {
  cookies.locale = "zh";
  const { locale } = await requestConfigFn({ requestLocale: Promise.resolve("fr") });
  assert.equal(locale, "zh");
});

test("the default locale applies when neither source is supported", async () => {
  cookies.locale = "de";
  const { locale } = await requestConfigFn({ requestLocale: Promise.resolve("fr") });
  assert.equal(locale, "en");
});

test("a missing requested locale uses the cookie", async () => {
  cookies.locale = "zh";
  const { locale } = await requestConfigFn({ requestLocale: Promise.resolve(undefined) });
  assert.equal(locale, "zh");
});

test("the default locale applies when the cookie is absent", async () => {
  cookies.locale = undefined;
  const { locale } = await requestConfigFn({ requestLocale: Promise.resolve("fr") });
  assert.equal(locale, "en");
});

test("host and framework messages land in the same config", async () => {
  cookies.locale = undefined;
  const { messages } = await requestConfigFn({ requestLocale: Promise.resolve("en") });
  assert.ok("home" in messages, "host namespace is missing");
  const framework = messages.framework as { common: Record<string, string> };
  assert.equal(framework.common.done, "Done");
});

test("the timezone cookie becomes the request time zone", async () => {
  cookies.timeZone = "Asia/Shanghai";
  const { timeZone } = await requestConfigFn({ requestLocale: Promise.resolve("en") });
  assert.equal(timeZone, "Asia/Shanghai");
});

test("an invalid timezone cookie falls back to UTC", async () => {
  cookies.timeZone = "Mars/Olympus_Mons";
  const { timeZone } = await requestConfigFn({ requestLocale: Promise.resolve("en") });
  assert.equal(timeZone, "UTC");
});

test("an absent timezone cookie falls back to UTC", async () => {
  cookies.timeZone = undefined;
  const { timeZone } = await requestConfigFn({ requestLocale: Promise.resolve("en") });
  assert.equal(timeZone, "UTC");
});
