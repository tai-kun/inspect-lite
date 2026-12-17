import { mergeConfig, defineConfig } from "vite-plus";

import { packConfig } from "../../../.config/vite.pkg.configs.ts";

export default defineConfig(
  mergeConfig(packConfig(import.meta.dirname), {
    pack: {
      deps: {
        neverBundle: ["node:util"],
      },
      entry: ["../src/index.ts", "../src/index.node.ts"],
      platform: "neutral",
    },
  }),
);
