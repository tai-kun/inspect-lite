#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { rmSync, statSync, mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { sep, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { isMainModule } from "./lib/main-module.mjs";
import { ROOT } from "./lib/project-paths.mjs";

const MAX_OUTPUT_LENGTH = 2000;

function printHelp() {
  console.log(`使い方: node scripts/check-skills.mjs

ルートの skills/<スキル名>/SKILL.md を skills パッケージの CLI でインストールできるか検証します。
対象のスキルがない場合は成功します。`);
}

function parseArgs(args) {
  for (const arg of args) {
    if (arg === "-h" || arg === "--help") {
      return { help: true };
    }

    throw new Error(`不明な引数です: ${arg}`);
  }

  return { help: false };
}

function isDirectory(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function findSkillDirectories(root) {
  const skillsDir = join(root, "skills");

  if (!isDirectory(skillsDir)) {
    return [];
  }

  return readdirSync(skillsDir)
    .filter((name) => !name.startsWith("."))
    .filter((name) => {
      const skillDir = join(skillsDir, name);

      return isDirectory(skillDir) && isFile(join(skillDir, "SKILL.md"));
    })
    .toSorted((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

function truncate(text) {
  if (text.length <= MAX_OUTPUT_LENGTH) {
    return text;
  }

  return `${text.slice(0, MAX_OUTPUT_LENGTH)}...(省略)`;
}

function resolveCliPath() {
  return fileURLToPath(import.meta.resolve("skills/bin/cli.mjs"));
}

function verifySkill(root, skillName) {
  const skillDir = resolve(join(root, "skills", skillName));
  const tmpDir = mkdtempSync(join(tmpdir(), "check-skills-"));
  const projectDir = join(tmpDir, "project");
  const projectRoot = resolve(projectDir);
  const homeDir = join(tmpDir, "home");

  try {
    mkdirSync(projectDir);
    mkdirSync(homeDir);

    const cliPath = resolveCliPath();
    const result = spawnSync(
      process.execPath,
      [
        cliPath,
        "add",
        skillDir,
        "--agent",
        "opencode",
        "--copy",
        "--yes",
        "--bypass-audit",
        "--json",
      ],
      {
        cwd: projectDir,
        env: {
          ...process.env,
          HOME: homeDir,
          DISABLE_TELEMETRY: "1",
          DO_NOT_TRACK: "1",
          CI: "1",
          NO_COLOR: "1",
        },
        timeout: 60_000,
        encoding: "utf8",
        maxBuffer: 10 * 1024 * 1024,
      },
    );

    const stdout = result.stdout ?? "";
    const stderr = result.stderr ?? "";
    const output = `stdout:\n${truncate(stdout.trim())}\nstderr:\n${truncate(stderr.trim())}`;

    if (result.error !== undefined) {
      if (result.error.code === "ETIMEDOUT") {
        throw new Error(`スキル ${skillName} の検証がタイムアウトしました（60 秒）。\n${output}`);
      }

      throw new Error(
        `スキル ${skillName} の検証で CLI を起動できませんでした: ${result.error.message}\n${output}`,
      );
    }

    if (result.status !== 0) {
      throw new Error(
        `スキル ${skillName} のインストールに失敗しました（終了コード: ${result.status ?? "不明"}）。\n${output}`,
      );
    }

    let entries;

    try {
      entries = JSON.parse(stdout);
    } catch (error) {
      throw new Error(
        `スキル ${skillName} の検証で CLI の JSON 出力を解釈できませんでした: ${error instanceof Error ? error.message : String(error)}\n${output}`,
        { cause: error },
      );
    }

    if (!Array.isArray(entries)) {
      throw new Error(`スキル ${skillName} の検証で JSON 出力が配列ではありません。\n${output}`);
    }

    const installed = entries.filter((entry) => entry?.status === "installed");

    if (installed.length === 0) {
      throw new Error(
        `スキル ${skillName} はインストール済みとして報告されませんでした。\n${output}`,
      );
    }

    for (const entry of installed) {
      if (
        typeof entry.path !== "string" ||
        !resolve(entry.path).startsWith(`${projectRoot}${sep}`)
      ) {
        throw new Error(
          `スキル ${skillName} のインストール先が一時プロジェクトディレクトリの配下ではありません: ${JSON.stringify(entry.path)}\n${output}`,
        );
      }

      if (!isFile(join(entry.path, "SKILL.md"))) {
        throw new Error(
          `スキル ${skillName} のインストール先に SKILL.md が見つかりません: ${JSON.stringify(entry.path)}\n${output}`,
        );
      }
    }
  } finally {
    rmSync(tmpDir, {
      force: true,
      recursive: true,
    });
  }
}

function checkSkills(root) {
  const skillNames = findSkillDirectories(root);
  const failures = [];

  for (const skillName of skillNames) {
    try {
      verifySkill(root, skillName);
    } catch (error) {
      failures.push({
        reason: error instanceof Error ? error.message : String(error),
        skillName,
      });
    }
  }

  if (failures.length > 0) {
    const detail = failures.map(({ reason, skillName }) => `- ${skillName}: ${reason}`).join("\n");

    throw new Error(`スキルの検証に失敗しました（${failures.length} 件）:\n${detail}`);
  }

  return skillNames;
}

function main() {
  const { help } = parseArgs(process.argv.slice(2));

  if (help) {
    printHelp();

    return;
  }

  const skillNames = checkSkills(ROOT);

  if (skillNames.length === 0) {
    console.log("検証対象のスキルはありません。");

    return;
  }

  console.log(`スキルの検証に成功しました: ${skillNames.join(", ")}`);
}

if (isMainModule(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

export { checkSkills, findSkillDirectories };
