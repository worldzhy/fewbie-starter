// Next.js instrumentation hook: runs once when the server process boots.
// Reports application liveness to the heartbeat server when the two
// HEARTBEAT_* env vars are configured; otherwise this is a safe no-op.
// ADR-108: the env-group namespaced NW_HEARTBEAT_* keys win over the legacy names.
export async function register(): Promise<void> {
  // The heartbeat SDK uses Node APIs; skip the edge runtime.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { startHeartbeat } = await import("@devbie/heartbeat-sdk");
  const endpoint = process.env.NW_HEARTBEAT_ENDPOINT ?? process.env.HEARTBEAT_ENDPOINT;
  const token = process.env.NW_HEARTBEAT_TOKEN ?? process.env.HEARTBEAT_TOKEN;
  if (endpoint && token) {
    startHeartbeat({ endpoint, token });
  }
}
