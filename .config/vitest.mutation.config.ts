import { defineConfig } from "vite-plus";

import viteConfig from "./vite.config.ts";

const requestedProject = process.env["VITEST_MUTATION_PROJECT"];
const projects = (viteConfig.test?.projects ?? []).filter((project) => {
  const inline = typeof project === "object" && "test" in project ? project : undefined;
  const rawName = inline?.test?.name;
  const name = typeof rawName === "string" ? rawName : rawName?.label;
  if (requestedProject !== undefined) {
    return name === requestedProject;
  }
  return name === undefined || !name.endsWith(" (browser)");
});

if (projects.length === 0) {
  throw new Error(`Unknown mutation test project: ${requestedProject}`);
}

export default defineConfig({
  ...viteConfig,
  test: {
    ...viteConfig.test,
    projects,
  },
});
