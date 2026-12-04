#!/usr/bin/env node

import { resolve } from "node:path";

import { readWorkspaceEntries, collectTransitiveDependencies } from "./lib/workspace-graph.mjs";

const ROOT = resolve(import.meta.dirname, "..");

function printHelp() {
  console.log(`使い方: node scripts/build-workspace-dependencies.mjs <target-directory>

<target-directory> の推移的な内部依存を、依存先から順に 1 行 1 ディレクトリーで出力します。
対象自身は出力に含めません。`);
}

function main() {
  const args = process.argv.slice(2);

  if (args.length !== 1 || args[0] === "-h" || args[0] === "--help") {
    printHelp();

    if (args.length === 1 && (args[0] === "-h" || args[0] === "--help")) {
      return;
    }

    throw new Error("対象ディレクトリーを 1 つ指定してください。");
  }

  const target = args[0];
  const { entries } = readWorkspaceEntries(ROOT);
  const dependencies = collectTransitiveDependencies(entries, target);

  for (const dependency of dependencies) {
    console.log(dependency.dir);
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
