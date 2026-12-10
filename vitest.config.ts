import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
    // wrangler's platform proxy starts a config file watcher; where the OS limits open watchers
    // (sandboxes, busy dev machines) it fails with EMFILE after the tests have run. That watcher
    // is not part of what is tested, so only that one error is ignored.
    onUnhandledError: (error) => !((error as NodeJS.ErrnoException).code === "EMFILE" && (error as NodeJS.ErrnoException).syscall === "watch"),
  },
});
