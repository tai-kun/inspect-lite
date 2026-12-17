#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { readJsonFile } from "./lib/file-io.mjs";
import { ROOT, WEBSITE_DIR } from "./lib/project-paths.mjs";
import { assertRootTsconfigReferencesMatch } from "./lib/tsconfig-references.mjs";
import { sameStringSet, parsePnpmWorkspacePackages } from "./lib/workspace-checks.mjs";
import {
  readWorkspaceEntries,
  listDependencyEntries,
  normalizeWorkspaceDir,
} from "./lib/workspace-graph.mjs";

function readCodeWorkspacePaths() {
  const files = readdirSync(ROOT).filter((name) => name.endsWith(".code-workspace"));

  if (files.length !== 1) {
    throw new Error(`ルートに *.code-workspace が ${files.length} 個あります（期待値: 1）。`);
  }

  const path = join(ROOT, files[0]);
  const content = readFileSync(path, "utf8");
  const paths = [];
  const pattern = /"path"\s*:\s*"(?<path>[^"]+)"/gu;
  let match;

  while ((match = pattern.exec(content)) !== null) {
    const value = normalizeWorkspaceDir(match.groups?.path ?? "");

    if (value !== "." && value !== "") {
      paths.push(value);
    }
  }

  return paths;
}

function assertInternalDependencyProtocols(entries) {
  const names = new Set(entries.map((entry) => entry.name).filter((name) => name !== undefined));

  for (const entry of entries) {
    const data = entry.data;

    if (data === undefined) {
      continue;
    }

    for (const { name, spec } of listDependencyEntries(data)) {
      if (!names.has(name) || name === entry.name) {
        continue;
      }

      if (typeof spec !== "string" || !spec.startsWith("workspace:")) {
        throw new Error(
          `${entry.dir}/package.json: 内部依存 ${name} は "workspace:" プロトコルで指定してください（現在: ${JSON.stringify(spec)}）。pnpm publish 時にバージョンが書き換わらず、依存範囲が古くなる恐れがあります。`,
        );
      }
    }
  }
}

function assertTsconfigReferences(dirs) {
  for (const dir of dirs) {
    const tsconfigPath = join(ROOT, dir, "tsconfig.json");

    if (!existsSync(tsconfigPath)) {
      continue;
    }

    const config = readJsonFile(tsconfigPath);
    const references = Array.isArray(config.references) ? config.references : [];
    const referenced = new Set(
      references.flatMap((reference) =>
        typeof reference === "object" &&
        reference !== null &&
        "path" in reference &&
        typeof reference.path === "string"
          ? [normalizeWorkspaceDir(reference.path)]
          : [],
      ),
    );
    const configDir = join(ROOT, dir, ".config");

    if (!existsSync(configDir)) {
      continue;
    }

    const candidates = readdirSync(configDir).filter(
      (name) => name.startsWith("tsconfig.") && name.endsWith(".json"),
    );
    const missing = candidates
      .map((name) => normalizeWorkspaceDir(`.config/${name}`))
      .filter((name) => !referenced.has(name))
      .toSorted((left, right) => (left < right ? -1 : left > right ? 1 : 0));

    if (missing.length > 0) {
      throw new Error(
        `${dir}/tsconfig.json: 次の tsconfig が references に含まれていません: ${missing.join(", ")}`,
      );
    }
  }
}

function assertUniqueEntries(entries, dirs) {
  if (entries.some((entry) => entry.missing)) {
    const missing = entries.filter((entry) => entry.missing).map((entry) => entry.path);

    throw new Error(`package.json が見つからないワークスペースがあります:\n${missing.join("\n")}`);
  }

  if (new Set(dirs).size !== dirs.length) {
    throw new Error("workspaces に同じディレクトリーが重複しています。");
  }

  const names = entries.map((entry) => entry.name);

  if (names.some((name) => name === undefined)) {
    throw new Error("name のないワークスペースがあります。");
  }

  if (new Set(names).size !== names.length) {
    throw new Error("workspaces のパッケージ名が重複しています。");
  }

  if (!dirs.includes(WEBSITE_DIR)) {
    throw new Error(`workspaces に ${WEBSITE_DIR} が含まれていません。`);
  }
}

function assertPnpmWorkspaceMatches(dirs) {
  const pnpmPath = join(ROOT, "pnpm-workspace.yaml");
  const pnpmPackages = parsePnpmWorkspacePackages(readFileSync(pnpmPath, "utf8"));

  if (pnpmPackages.length === 0) {
    throw new Error(
      `${pnpmPath}: packages の一覧が見つかりません（期待値: "packages:" に続くフロー配列）。`,
    );
  }

  if (!sameStringSet(dirs, pnpmPackages)) {
    throw new Error(
      `pnpm-workspace.yaml の packages が package.json の workspaces と一致しません。\npackage.json: ${JSON.stringify(dirs)}\npnpm-workspace.yaml: ${JSON.stringify(pnpmPackages)}`,
    );
  }
}

function assertCodeWorkspaceMatches(dirs) {
  const codeWorkspacePaths = readCodeWorkspacePaths();

  if (!sameStringSet(dirs, codeWorkspacePaths)) {
    throw new Error(
      `*.code-workspace の folders が package.json の workspaces と一致しません。\nworkspaces: ${JSON.stringify(dirs)}\ncode-workspace: ${JSON.stringify(codeWorkspacePaths)}`,
    );
  }
}

function main() {
  const { entries } = readWorkspaceEntries(ROOT);
  const dirs = entries.map((entry) => normalizeWorkspaceDir(entry.dir));

  assertUniqueEntries(entries, dirs);
  assertPnpmWorkspaceMatches(dirs);
  assertCodeWorkspaceMatches(dirs);
  assertInternalDependencyProtocols(entries);
  assertTsconfigReferences(dirs);
  assertRootTsconfigReferencesMatch(dirs, ROOT);
  console.log("workspace 定義は一貫しています。");
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
