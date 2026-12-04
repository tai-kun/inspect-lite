#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";

import { isMainModule } from "../lib/main-module.mjs";
import { isPrivatePackage } from "../lib/package-data.mjs";
import { readWorkspaceEntries, normalizeWorkspaceDir } from "../lib/workspace-graph.mjs";

const ROOT = resolve(import.meta.dirname, "../..");

function parseTargetDirectories(rawEnv, cliArgs = []) {
  if (cliArgs.length > 0) {
    return cliArgs.map((dir) => normalizeWorkspaceDir(dir));
  }

  if (rawEnv === undefined || rawEnv.trim() === "") {
    return null;
  }

  let parsed;

  try {
    parsed = JSON.parse(rawEnv);
  } catch (error) {
    throw new Error(
      `PACKAGE_DIRS を JSON として解釈できませんでした: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === "string" && item !== "")) {
    throw new Error("PACKAGE_DIRS は空でない文字列の JSON 配列で指定してください。");
  }

  return parsed.map((dir) => normalizeWorkspaceDir(dir));
}

function selectTargetEntries(entries, targetDirectories) {
  if (targetDirectories === null) {
    return entries.filter((entry) => !entry.missing && !isPrivatePackage(entry.data));
  }

  const byDir = new Map(entries.map((entry) => [normalizeWorkspaceDir(entry.dir), entry]));
  const selected = [];
  const seen = new Set();

  for (const rawDir of targetDirectories) {
    const dir = normalizeWorkspaceDir(rawDir);

    if (seen.has(dir)) {
      continue;
    }

    seen.add(dir);

    const entry = byDir.get(dir);

    if (entry === undefined || entry.missing) {
      throw new Error(`${dir}: 対象のワークスペースが見つかりません。`);
    }

    if (!isPrivatePackage(entry.data)) {
      selected.push(entry);
    }
  }

  return selected;
}

function runCheck(dir, args, label) {
  const result = spawnSync("pnpm", args, {
    cwd: join(ROOT, dir),
    stdio: "inherit",
  });

  if (result.error !== undefined) {
    throw new Error(`${dir}: ${label} を起動できませんでした。${result.error.message}`);
  }

  if (result.status !== 0) {
    throw new Error(`${dir}: ${label} が失敗しました（終了コード: ${result.status ?? "不明"}）。`);
  }
}

function verifyPackage(dir, runnerTemp) {
  const packResult = spawnSync("pnpm", ["pack", "--pack-destination", runnerTemp], {
    cwd: join(ROOT, dir),
    encoding: "utf8",
  });

  if (packResult.error !== undefined) {
    throw new Error(`${dir}: pnpm pack を起動できませんでした。${packResult.error.message}`);
  }

  if (packResult.status !== 0) {
    throw new Error(
      `${dir}: pnpm pack が失敗しました（終了コード: ${packResult.status ?? "不明"}）。`,
    );
  }

  const file = packResult.stdout
    .split("\n")
    .findLast((line) => line.trim() !== "")
    ?.trim();

  if (file === undefined) {
    throw new Error(`${dir}: pnpm pack の出力からファイル名を取得できませんでした。`);
  }

  runCheck(dir, ["exec", "publint", file], "publint");
  runCheck(dir, ["exec", "attw", "--profile", "esm-only", file], "attw");
}

function main() {
  const runnerTemp = process.env.RUNNER_TEMP;

  if (runnerTemp === undefined || runnerTemp === "") {
    throw new Error(
      "RUNNER_TEMP が設定されていません。GitHub Actions の実行環境で使ってください。",
    );
  }

  const { entries } = readWorkspaceEntries(ROOT);
  const targetDirectories = parseTargetDirectories(process.env.PACKAGE_DIRS, process.argv.slice(2));
  const targets = selectTargetEntries(entries, targetDirectories);

  for (const entry of targets) {
    verifyPackage(entry.dir, runnerTemp);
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

export { isPrivatePackage, selectTargetEntries, parseTargetDirectories };
