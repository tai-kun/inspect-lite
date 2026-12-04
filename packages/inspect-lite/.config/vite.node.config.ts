import { defineConfig } from "vite-plus";

export default defineConfig({
  oxc: { target: "es2020" },
  test: {
    exclude: ["tests/**/*.client.test.ts"],
    include: ["tests/**/*.test.ts"],

    coverage: {
      exclude: ["src/index.ts", "src/index.node.ts"],
      include: ["src/**/*.ts"],

      provider: "v8",
      reporter: ["text", "json-summary", "html"],
      thresholds: {
        lines: 85,
        branches: 85,
        functions: 85,
        statements: 85,
      },
      reportsDirectory: "./coverage/node",
    },
  },
});
