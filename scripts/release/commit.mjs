#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

import { issueNotice, appendOutputs } from "../lib/github-actions.mjs";
import { isMainModule } from "../lib/main-module.mjs";
import { parseReleaseList } from "../lib/release-list.mjs";
import { readCommandOutput, runCommandOrThrow } from "../lib/run-command.mjs";

const ROOT = resolve(import.meta.dirname, "../..");

function commitFilePaths(listText) {
  const paths = ["CHANGELOG.md", "pnpm-lock.yaml"];

  for (const entry of parseReleaseList(listText)) {
    paths.push(`${entry.dir}/package.json`);
  }

  return paths;
}

function runGit(args) {
  runCommandOrThrow("git", args, {
    cwd: ROOT,
    stdio: "inherit",
  });
}

function readGit(args) {
  return readCommandOutput("git", args, { cwd: ROOT });
}

function hasStagedChanges() {
  const result = spawnSync("git", ["diff", "--cached", "--quiet"], {
    cwd: ROOT,
    stdio: "inherit",
  });

  if (result.error !== undefined) {
    throw new Error(`git diff を起動できませんでした。${result.error.message}`);
  }

  if (result.status === 0) {
    return false;
  }

  if (result.status === 1) {
    return true;
  }

  throw new Error(
    `git diff --cached --quiet が失敗しました（終了コード: ${result.status ?? "不明"}）。`,
  );
}

function main() {
  const listText = process.env.LIST ?? "";
  const message = process.env.MESSAGE ?? "";

  if (listText === "") {
    throw new Error("LIST が設定されていません。");
  }

  if (message === "") {
    throw new Error("MESSAGE が設定されていません。");
  }

  runGit(["config", "user.name", "github-actions[bot]"]);
  runGit(["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);
  runGit(["add", "--", ...commitFilePaths(listText)]);

  if (!hasStagedChanges()) {
    issueNotice("コミット対象の変更がないためコミットをスキップします。");
    appendOutputs({ committed: "false" });

    return;
  }

  runGit(["commit", "-m", message]);

  let branch = process.env.BRANCH ?? "";

  if (branch === "") {
    try {
      branch = readGit(["branch", "--show-current"]);
    } catch {
      branch = "";
    }
  }

  if (branch === "") {
    throw new Error("現在のブランチを特定できません。");
  }

  try {
    runGit(["push", "origin", `HEAD:${branch}`]);
  } catch {
    issueNotice("push に失敗したため rebase して再試行します。");
    runGit(["pull", "--rebase", "origin", branch]);
    runGit(["push", "origin", `HEAD:${branch}`]);
  }

  appendOutputs({
    sha: readGit(["rev-parse", "HEAD"]),
    branch,
    committed: "true",
  });
}

if (isMainModule(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

export { commitFilePaths };
