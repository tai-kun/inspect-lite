#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { isMainModule } from "../lib/main-module.mjs";

function readPublishedSpecs(filePath) {
  let content;

  try {
    content = readFileSync(filePath, "utf8");
  } catch {
    return [];
  }

  if (content === "") {
    return [];
  }

  const specs = [];

  for (const line of content.split("\n")) {
    if (line === "") {
      continue;
    }

    specs.push(line);
  }

  return specs.toReversed();
}

function unpublishSpec(spec) {
  console.log(`${spec} の npm 公開を取り消します。`);

  const result = spawnSync("npm", ["unpublish", spec], {
    stdio: "inherit",
  });

  if (result.status !== 0) {
    console.log(`::warning::${spec} の取り消しに失敗しました。手動で確認してください。`);

    return false;
  }

  return true;
}

function main() {
  const runnerTemp = process.env.RUNNER_TEMP;

  if (runnerTemp === undefined || runnerTemp === "") {
    throw new Error("RUNNER_TEMP が設定されていません。");
  }

  const publishedFile = join(runnerTemp, "released-npm.txt");
  const specs = readPublishedSpecs(publishedFile);

  if (specs.length === 0) {
    console.log("::notice::この実行で公開したパッケージはないため取り消しをスキップします。");

    return;
  }

  for (const spec of specs) {
    unpublishSpec(spec);
  }
}

if (isMainModule(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
