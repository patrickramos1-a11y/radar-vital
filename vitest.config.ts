import path from "path";
import { fileURLToPath } from "url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(path.dirname(fileURLToPath(import.meta.url)), "./src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    // These PGlite scripts run directly with Node; Vitest rewrites their file URLs on Windows.
    exclude: [...configDefaults.exclude, "supabase/tests/**/*.test.mjs", "cloudflare/tests/**"],
    coverage: {
      reporter: ["text", "html"],
    },
  },
});
