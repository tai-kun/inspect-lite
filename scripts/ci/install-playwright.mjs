#!/usr/bin/env node

import { spawnSync } from "node:child_process";

import { isMainModule } from "../lib/main-module.mjs";
import { isJsonObject } from "../lib/package-data.mjs";
import { readJson } from "../lib/workspace-graph.mjs";

const MAX_ATTEMPTS = 3;

const RETRY_INTERVAL_SECONDS = 10;

const DEFAULT_TIMEOUT_MINUTES = 4;

function needsPlaywright(packageData) {
  if (!isJsonObject(packageData)) {
    return false;
  }

  for (const key of ["dependencies", "devDependencies"]) {
    const deps = packageData[key];

    if (!isJsonObject(deps)) {
      continue;
    }

    if (Object.keys(deps).some((name) => name.includes("playwright"))) {
      return true;
    }
  }

  return false;
}

function parseTimeoutMinutes(raw) {
  if (raw === undefined || raw === "") {
    return DEFAULT_TIMEOUT_MINUTES;
  }

  const minutes = Number(raw);

  if (!Number.isFinite(minutes) || minutes <= 0) {
    throw new Error(
      `PLAYWRIGHT_TIMEOUT_MINUTES が不正です: ${JSON.stringify(raw)}。正の数を指定してください。`,
    );
  }

  return minutes;
}

function sleepSeconds(seconds) {
  spawnSync("sleep", [String(seconds)], { stdio: "inherit" });
}

function installPlaywright(targetDir, timeoutMinutes) {
  const timeout = timeoutMinutes * 60 * 1000;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    console.log(`Playwright をインストールします。（試行 ${attempt}/${MAX_ATTEMPTS}）`);

    const result = spawnSync("pnpm", ["exec", "playwright", "install", "--with-deps"], {
      cwd: targetDir,
      stdio: "inherit",
      timeout,
    });

    if (result.status === 0) {
      return;
    }

    if (attempt === MAX_ATTEMPTS) {
      throw new Error(
        `Playwright のインストールに失敗しました。（試行 ${attempt}/${MAX_ATTEMPTS}）`,
      );
    }

    console.log(
      `Playwright のインストールに失敗したため ${RETRY_INTERVAL_SECONDS} 秒待機して再試行します。（試行 ${attempt}/${MAX_ATTEMPTS}）`,
    );
    sleepSeconds(RETRY_INTERVAL_SECONDS);
  }
}

function main() {
  const packageData = readJson("package.json");

  if (!needsPlaywright(packageData)) {
    console.log("playwright への依存がないためインストールをスキップします。");

    return;
  }

  installPlaywright(process.cwd(), parseTimeoutMinutes(process.env.PLAYWRIGHT_TIMEOUT_MINUTES));
}

if (isMainModule(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

export { needsPlaywright, installPlaywright, parseTimeoutMinutes };
