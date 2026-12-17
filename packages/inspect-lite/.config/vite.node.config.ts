import { mergeConfig, defineConfig } from "vite-plus";

import { nodeTestConfig } from "../../../.config/vite.pkg.configs.ts";

export default defineConfig(
  mergeConfig(nodeTestConfig(import.meta.dirname), {
    test: {
      exclude: ["tests/**/*.client.test.ts"],
      include: ["tests/**/*.test.ts"],
      coverage: {
        exclude: ["src/index.ts", "src/index.node.ts"],
        include: ["src/**/*.ts"],
        reportsDirectory: "./coverage/node",
      },
    },
  }),
);
