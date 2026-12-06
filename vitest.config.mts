import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

// ADR-081: the whole ecosystem runs one test runner. The framework tests that
// ship with this template run here unchanged in every host, and `scripts/`
// carries the gate self-tests. TSX needs no extra plugin: Vite transforms it
// with the `jsx` mode from tsconfig.json.
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "jsdom",
    globals: false,
    include: ["src/**/*.{test,spec}.{ts,tsx}", "scripts/**/*.test.mjs"],
    exclude: ["**/node_modules/**", "**/dist/**", ".next/**"],
  },
});
