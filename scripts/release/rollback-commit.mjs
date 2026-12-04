#!/usr/bin/env node

import { spawnSync } from "node:child_process";

import { isMainModule } from "../lib/main-module.mjs";

function readRemoteSha(branch) {
  const result = spawnSync("git", ["rev-parse", `origin/${branch}`], {
    stdio: ["ignore", "pipe", "ignore"],
    encoding: "utf8",
  });

  if (result.status !== 0) {
    return "";
  }

  if (typeof result.stdout !== "string") {
    return "";
  }

  return result.stdout.trim();
}

function main() {
  const commitSha = process.env.COMMIT_SHA ?? "";
  const commitBranch = process.env.COMMIT_BRANCH ?? "";

  if (commitBranch === "") {
    console.log(
      "::warning::fetch に失敗したためコミットの取り消しをスキップします。手動で確認してください。",
    );

    return;
  }

  const fetched = spawnSync("git", ["fetch", "origin", commitBranch, "--tags", "--force"], {
    stdio: "inherit",
  });

  if (fetched.status !== 0) {
    console.log(
      "::warning::fetch に失敗したためコミットの取り消しをスキップします。手動で確認してください。",
    );

    return;
  }

  const remoteSha = readRemoteSha(commitBranch);

  if (commitSha === "" || remoteSha !== commitSha) {
    console.log(
      "::notice::リモート先頭がこの実行の release コミットではないためコミットの取り消しをスキップします。",
    );

    return;
  }

  console.log(`release コミットを取り消します: ${commitSha}`);

  const pushed = spawnSync(
    "git",
    ["push", "--force-with-lease", "origin", `HEAD~1:${commitBranch}`],
    {
      stdio: "inherit",
    },
  );

  if (pushed.status !== 0) {
    console.log(
      "::warning::release コミットの取り消し push に失敗しました。手動で確認してください。",
    );

    return;
  }

  const reset = spawnSync("git", ["reset", "--hard", "HEAD~1"], {
    stdio: "inherit",
  });

  if (reset.status !== 0) {
    console.log("::warning::ローカルの reset に失敗しました。");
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
