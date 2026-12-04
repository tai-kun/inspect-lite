import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    dts: {
      generator: "oxc",
      sourcemap: true,
    },
    deps: {
      neverBundle: ["node:util"],
    },
    entry: ["../src/index.ts", "../src/index.node.ts"],
    format: ["esm"],
    outDir: "../dist",
    target: "es2020",
    platform: "neutral",
    tsconfig: "tsconfig.build.json",
    sourcemap: true,
    fixedExtension: false,
  },
});
