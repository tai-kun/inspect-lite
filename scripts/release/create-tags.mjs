#!/usr/bin/env node

import { resolve } from "node:path";

import { releaseCount } from "../lib/environment.mjs";
import { issueNotice } from "../lib/github-actions.mjs";
import { isMainModule } from "../lib/main-module.mjs";
import { parseReleaseList } from "../lib/release-list.mjs";
import { runCommandOrThrow } from "../lib/run-command.mjs";

const ROOT = resolve(import.meta.dirname, "../..");

function runGit(args) {
  runCommandOrThrow("git", args, {
    cwd: ROOT,
    stdio: "inherit",
  });
}

function main() {
  const listText = process.env.LIST ?? "";
  const releaseTag = process.env.RELEASE_TAG ?? "";
  const tags = [];

  for (const { name, version } of parseReleaseList(listText)) {
    const tag = `${name}@${version}`;
    runGit(["tag", "-a", tag, "-m", tag]);
    tags.push(tag);
  }

  if (releaseCount() > 1 && releaseTag !== "") {
    runGit(["tag", "-a", releaseTag, "-m", releaseTag]);
    tags.push(releaseTag);
  }

  if (tags.length === 0) {
    issueNotice("作成するタグがありません。");

    return;
  }

  runGit(["push", "--atomic", "origin", ...tags]);
}

if (isMainModule(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
