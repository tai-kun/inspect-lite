import { mergeConfig, defineConfig } from "vite-plus";

import { browserTestConfig } from "../../../.config/vite.pkg.configs.ts";

export default defineConfig(
  mergeConfig(browserTestConfig(import.meta.dirname), {
    test: {
      exclude: ["tests/**/*.server.test.ts"],
      include: ["tests/**/*.test.ts"],
      coverage: {
        exclude: ["src/index.ts", "src/index.node.ts", "src/inspect-lite.node.ts"],
        include: ["src/**/*.ts"],
        reportsDirectory: "./coverage/browser",
      },
    },
  }),
);
