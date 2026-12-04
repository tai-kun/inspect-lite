#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { writeFileSync, appendFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { issueNotice } from "../lib/github-actions.mjs";
import { isMainModule } from "../lib/main-module.mjs";
import { parseReleaseList } from "../lib/release-list.mjs";

const ROOT = resolve(import.meta.dirname, "../..");
const PUBLISH_INTERVAL_SECONDS = 15;
const MAX_RETRIES = 5;
const RETRY_BASE_SECONDS = 30;

function isRateLimitError(text) {
  return /429|too many requests|rate limit/iu.test(text);
}

function backoffSeconds(attempt, baseSeconds) {
  return baseSeconds * 2 ** (attempt - 1);
}

function sleepSeconds(seconds) {
  const result = spawnSync("sleep", [String(seconds)], { stdio: "inherit" });

  if (result.error !== undefined) {
    throw new Error(`sleep を起動できませんでした。${result.error.message}`);
  }

  if (result.status !== 0) {
    throw new Error(`sleep が失敗しました（終了コード: ${result.status ?? "不明"}）。`);
  }
}

function publishWithRetry(dir, name, version) {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    console.log(`${name}@${version} を公開します。（試行 ${attempt}/${MAX_RETRIES}）`);

    const result = spawnSync(
      "pnpm",
      ["publish", "--access", "public", "--no-git-checks", "--provenance"],
      {
        cwd: join(ROOT, dir),
        encoding: "utf8",
      },
    );
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;

    if (output !== "") {
      console.log(output);
    }

    if (result.error === undefined && result.status === 0) {
      return;
    }

    if (!isRateLimitError(output)) {
      throw new Error(`${name}@${version} の公開に失敗しました。`);
    }

    if (attempt >= MAX_RETRIES) {
      throw new Error(`${name}@${version} の公開でレート制限が解消しませんでした。`);
    }

    const waitSeconds = backoffSeconds(attempt, RETRY_BASE_SECONDS);
    issueNotice(
      `npm のレート制限を検出しました。${waitSeconds}s 待機して再試行します。（試行 ${attempt}/${MAX_RETRIES}）`,
    );
    sleepSeconds(waitSeconds);
  }
}

function main() {
  const listText = process.env.LIST ?? "";

  if (listText === "") {
    throw new Error("LIST が設定されていません。");
  }

  const runnerTemp = process.env.RUNNER_TEMP ?? "";

  if (runnerTemp === "") {
    throw new Error("RUNNER_TEMP が設定されていません。");
  }

  const publishedFile = join(runnerTemp, "released-npm.txt");
  writeFileSync(publishedFile, "", "utf8");

  let first = true;

  for (const { dir, name, version } of parseReleaseList(listText)) {
    if (first) {
      first = false;
    } else {
      issueNotice(`npm のレート制限を避けるため ${PUBLISH_INTERVAL_SECONDS}s 待機します。`);
      sleepSeconds(PUBLISH_INTERVAL_SECONDS);
    }

    publishWithRetry(dir, name, version);
    appendFileSync(publishedFile, `${name}@${version}\n`, "utf8");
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

export { backoffSeconds, isRateLimitError };
