#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import { isMainModule } from "../lib/main-module.mjs";

const ROOT = resolve(import.meta.dirname, "../..");
const CONFIG_TARGETS = [
  {
    command: "pnpm",
    baseArgs: ["exec", "vp", "test", "run"],
    configFile: "vite.node.config.ts",
  },
  {
    command: "bun",
    baseArgs: ["run", "--bun", "vp", "test", "run"],
    configFile: "vite.bun.config.ts",
  },
  {
    command: "pnpm",
    baseArgs: ["exec", "vp", "test", "run"],
    configFile: "vite.browser.config.ts",
  },
];

function printHelp() {
  console.log(`使い方: node scripts/ci/run-package-tests.mjs <target-directory>

<target-directory> のテストを実行します。
vite.bun.config.ts がある場合は Bun ランタイムで実行します。
CHANGED_REF が設定されている場合は Vitest の --changed で差分関連テストのみを実行し、
未設定の場合は --coverage 付きで全テストを実行します。`);
}

function buildTestCommands(packageDir, changedRef = "", fileExists = existsSync) {
  const commands = [];

  for (const { command, baseArgs, configFile } of CONFIG_TARGETS) {
    const configPath = join(packageDir, ".config", configFile);

    if (!fileExists(configPath)) {
      continue;
    }

    const args = [...baseArgs, "--config", `./.config/${configFile}`];

    if (changedRef !== "") {
      args.push("--changed", changedRef, "--passWithNoTests");
    } else {
      args.push("--coverage");
    }

    commands.push({
      args,
      command,
      configFile,
    });
  }

  if (commands.length === 0) {
    throw new Error(`${packageDir}: テスト設定ファイルが見つかりません。`);
  }

  return commands;
}

function hasCommand(command, spawn = spawnSync) {
  const result = spawn(command, ["--version"], {
    stdio: "ignore",
  });

  return result.error === undefined && result.status === 0;
}

function ensureRequiredCommands(commands, commandExists = hasCommand) {
  for (const { command, configFile } of commands) {
    if (command === "bun" && !commandExists(command)) {
      throw new Error(
        `${configFile} が存在しますが、${command} コマンドが見つかりません。Bun をインストールしてから再実行してください。`,
      );
    }
  }
}

function main() {
  const args = process.argv.slice(2);

  if (args.length === 1 && (args[0] === "-h" || args[0] === "--help")) {
    printHelp();

    return;
  }

  if (args.length !== 1 || args[0] === "") {
    printHelp();
    throw new Error("対象ディレクトリーを 1 つ指定してください。");
  }

  const targetDir = args[0];
  const packageDir = resolve(ROOT, targetDir);
  const changedRef = (process.env.CHANGED_REF ?? "").trim();
  const commands = buildTestCommands(packageDir, changedRef);

  ensureRequiredCommands(commands);

  for (const { args: commandArgs, command, configFile } of commands) {
    const result = spawnSync(command, commandArgs, {
      cwd: packageDir,
      env: {
        ...process.env,
        CI: "1",
      },
      stdio: "inherit",
    });

    if (result.error !== undefined) {
      throw new Error(
        `${targetDir} (${configFile}): テストを起動できませんでした。${result.error.message}`,
      );
    }

    if (result.status !== 0) {
      throw new Error(
        `${targetDir} (${configFile}): テストが失敗しました（終了コード: ${result.status ?? "不明"}）。`,
      );
    }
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

export { hasCommand, buildTestCommands, ensureRequiredCommands };
