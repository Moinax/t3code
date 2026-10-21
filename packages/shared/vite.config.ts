import { defineConfig } from "vite-plus";

// Tests borrow the root vite.config.ts; this file configures cached `vp run` tasks.
export default defineConfig({
  // Fork: fork updaters bundled before the root-config fix run `vp test run <files>` here
  // without --config, so the gt-i18n tests need the root i18n setup on this path too.
  test: { setupFiles: ["./src/testing/i18n.ts"] },
  run: {
    tasks: {
      test: {
        command: "vp test run --config ../../vite.config.ts --dir .",
        cache: {
          // Vitest reads and rewrites these caches while running otherwise unchanged tests.
          input: [{ auto: true }, "!**/node_modules/.vite/**", "!**/node_modules/.vitest-cache/**"],
          output: [],
          untrackedEnv: ["GITHUB_ACTIONS", "GITHUB_STEP_SUMMARY"],
        },
      },
    },
  },
});
