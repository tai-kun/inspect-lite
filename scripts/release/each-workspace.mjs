#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { needsPlaywright, installPlaywright } from "../ci/install-playwright.mjs";
import { endGroup, startGroup, issueNotice } from "../lib/github-actions.mjs";
import { isMainModule } from "../lib/main-module.mjs";
import { isPrivatePackage } from "../lib/package-data.mjs";
import { TEMPLATE_WEBSITE_DIR } from "../lib/template-constants.mjs";
import { readWorkspaceEntries } from "../lib/workspace-graph.mjs";

const ROOT = join(import.meta.dirname, "..", "..");

function hasTask(tasksJson, taskName) {
  let tasks;

  try {
    tasks = JSON.parse(tasksJson);
  } catch {
    return false;
  }

  if (!Array.isArray(tasks)) {
    return false;
  }

  return tasks.some((task) => typeof task === "object" && task !== null && task.name === taskName);
}

function hasBuildScript(packageData) {
  if (typeof packageData !== "object" || packageData === null || Array.isArray(packageData)) {
    return false;
  }

  const scripts = packageData.scripts;

  if (typeof scripts !== "object" || scripts === null || Array.isArray(scripts)) {
    return false;
  }

  return typeof scripts.build === "string";
}

function shouldInstallPlaywright(packageData, browsersPath) {
  if (typeof browsersPath === "string" && browsersPath !== "") {
    return false;
  }

  return needsPlaywright(packageData);
}

function runOrThrow(command, args, dir) {
  const result = spawnSync(command, args, {
    cwd: join(ROOT, dir),
    stdio: "inherit",
  });

  if (result.error !== undefined) {
    throw new Error(`${dir}: ${command} を起動できませんでした。${result.error.message}`);
  }

  if (result.status !== 0) {
    throw new Error(`${dir}: ${command} が失敗しました（終了コード: ${String(result.status)}）。`);
  }
}

function listMiseTasksJson(dir) {
  const result = spawnSync("mise", ["tasks", "--json"], {
    cwd: join(ROOT, dir),
    encoding: "utf8",
  });

  if (result.error !== undefined) {
    throw new Error(`${dir}: mise tasks --json を起動できませんでした。${result.error.message}`);
  }

  if (result.status !== 0) {
    throw new Error(
      `${dir}: mise tasks --json が失敗しました（終了コード: ${String(result.status)}）。`,
    );
  }

  return result.stdout;
}

function withGroup(title, run) {
  startGroup(title);

  try {
    run();
  } finally {
    endGroup();
  }
}

function runBuild(entries) {
  for (const entry of entries) {
    if (entry.missing || entry.name === TEMPLATE_WEBSITE_DIR) {
      continue;
    }

    const dir = entry.dir;

    if (!hasBuildScript(entry.data)) {
      issueNotice(`${dir} には build スクリプトがないためスキップします。`);

      continue;
    }

    withGroup(dir, () => {
      runOrThrow("pnpm", ["run", "build"], dir);
    });
  }
}

function runCheck(entries) {
  for (const entry of entries) {
    if (entry.missing || isPrivatePackage(entry.data)) {
      continue;
    }

    const dir = entry.dir;

    withGroup(dir, () => {
      if (!hasTask(listMiseTasksJson(dir), "test:check")) {
        issueNotice(`${dir} には test:check タスクがないためスキップします。`);

        return;
      }

      runOrThrow("mise", ["run", "test:check"], dir);
    });
  }
}

function runTest(entries) {
  for (const entry of entries) {
    if (entry.missing || isPrivatePackage(entry.data)) {
      continue;
    }

    const dir = entry.dir;

    withGroup(dir, () => {
      if (shouldInstallPlaywright(entry.data, process.env.PLAYWRIGHT_BROWSERS_PATH)) {
        installPlaywright(join(ROOT, dir), 9);
      }

      if (existsSync(join(ROOT, dir, "scripts", "pretest.sh"))) {
        runOrThrow("bash", ["-euo", "pipefail", "./scripts/pretest.sh"], dir);
      }

      if (!hasTask(listMiseTasksJson(dir), "test")) {
        issueNotice(`${dir} には test タスクがないためスキップします。`);

        return;
      }

      runOrThrow("mise", ["run", "test"], dir);
    });
  }
}

const MODES = {
  test: runTest,
  build: runBuild,
  check: runCheck,
};

function printHelp() {
  console.log(`使い方: node scripts/release/each-workspace.mjs <build|check|test>

release ワークフローのビルド・静的検証・テストを各ワークスペースで実行します。
第 1 引数に build、check、test のいずれかを指定します。`);
}

function main() {
  const args = process.argv.slice(2);
  const mode = args.length === 1 ? args[0] : undefined;
  const run = mode === undefined ? undefined : MODES[mode];

  if (run === undefined) {
    printHelp();

    throw new Error("build、check、test のいずれか 1 つを指定してください。");
  }

  const { entries } = readWorkspaceEntries(ROOT);

  run(entries);
}

if (isMainModule(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

export { hasTask, hasBuildScript, shouldInstallPlaywright };
