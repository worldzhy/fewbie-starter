import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";

import { register } from "@/instrumentation";

/**
 * The instrumentation hook is the starter's liveness/health surface: it starts
 * the heartbeat reporter once the Node runtime boots. The SDK is mocked so the
 * test only observes the wiring, and the env keys are restored after each case.
 */
const calls = vi.hoisted(() => [] as Array<{ endpoint: string; token: string }>);

vi.mock("@devbie/heartbeat-sdk", () => ({
  startHeartbeat: (options: { endpoint: string; token: string }) => {
    calls.push(options);
  },
}));

const ENV_KEYS = [
  "NEXT_RUNTIME",
  "HEARTBEAT_ENDPOINT",
  "HEARTBEAT_TOKEN",
  "NW_HEARTBEAT_ENDPOINT",
  "NW_HEARTBEAT_TOKEN",
] as const;
const saved = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  calls.length = 0;
  for (const key of ENV_KEYS) {
    const value = saved.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test("starts the heartbeat when the Node runtime has both variables", async () => {
  process.env.NEXT_RUNTIME = "nodejs";
  process.env.HEARTBEAT_ENDPOINT = "https://heartbeat.example/report";
  process.env.HEARTBEAT_TOKEN = "token-1";

  await register();

  assert.deepEqual(calls, [{ endpoint: "https://heartbeat.example/report", token: "token-1" }]);
});

test("does nothing outside the Node runtime", async () => {
  process.env.NEXT_RUNTIME = "edge";
  process.env.HEARTBEAT_ENDPOINT = "https://heartbeat.example/report";
  process.env.HEARTBEAT_TOKEN = "token-1";

  await register();

  assert.equal(calls.length, 0);
});

test("does nothing without an endpoint", async () => {
  process.env.NEXT_RUNTIME = "nodejs";
  delete process.env.HEARTBEAT_ENDPOINT;
  process.env.HEARTBEAT_TOKEN = "token-1";

  await register();

  assert.equal(calls.length, 0);
});

test("does nothing without a token", async () => {
  process.env.NEXT_RUNTIME = "nodejs";
  process.env.HEARTBEAT_ENDPOINT = "https://heartbeat.example/report";
  delete process.env.HEARTBEAT_TOKEN;

  await register();

  assert.equal(calls.length, 0);
});

test("prefers the env-group NW_ keys over the legacy names (ADR-108)", async () => {
  process.env.NEXT_RUNTIME = "nodejs";
  process.env.HEARTBEAT_ENDPOINT = "https://legacy.example/report";
  process.env.HEARTBEAT_TOKEN = "legacy-token";
  process.env.NW_HEARTBEAT_ENDPOINT = "https://group.example/report";
  process.env.NW_HEARTBEAT_TOKEN = "group-token";

  await register();

  assert.deepEqual(calls, [{ endpoint: "https://group.example/report", token: "group-token" }]);
});
