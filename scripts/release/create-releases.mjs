#!/usr/bin/env node

import { join, resolve } from "node:path";

import { releaseCount } from "../lib/environment.mjs";
import { isMainModule } from "../lib/main-module.mjs";
import { parseReleaseList } from "../lib/release-list.mjs";
import { runCommandOrThrow } from "../lib/run-command.mjs";

const ROOT = resolve(import.meta.dirname, "../..");

function runGh(args) {
  runCommandOrThrow("gh", args, {
    cwd: ROOT,
    stdio: "inherit",
  });
}

function changelogEntryFile() {
  const runnerTemp = process.env.RUNNER_TEMP ?? "";

  if (runnerTemp === "") {
    throw new Error("RUNNER_TEMP が設定されていません。");
  }

  return join(runnerTemp, "release-changelog.md");
}

function main() {
  if (releaseCount() > 1) {
    runGh([
      "release",
      "create",
      process.env.RELEASE_TAG ?? "",
      "--title",
      `v${process.env.RELEASE_VERSION ?? ""}`,
      "--notes-file",
      changelogEntryFile(),
    ]);

    return;
  }

  const listText = process.env.LIST ?? "";

  for (const { name, version } of parseReleaseList(listText)) {
    const tag = `${name}@${version}`;
    runGh(["release", "create", tag, "--title", tag, "--notes-file", changelogEntryFile()]);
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
