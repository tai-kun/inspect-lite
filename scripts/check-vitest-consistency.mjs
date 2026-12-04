#!/usr/bin/env node

import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { unquote, readCatalog } from "./lib/pnpm-catalog.mjs";
import { parseFixFlag as parseArgs } from "./lib/run-command.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const VITE_PLUS_PACKAGE_PATH = join(ROOT, "node_modules", "vite-plus", "package.json");
const VITEST_SCOPED_PACKAGE = /^@vitest\//u;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u;

function readBundledVitestVersion(vitePlusPackage) {
  const spec = vitePlusPackage?.dependencies?.vitest;

  if (typeof spec !== "string") {
    return undefined;
  }

  const version = spec.replace(/^=/u, "");

  return SEMVER.test(version) ? version : undefined;
}

function findVersionMismatches(catalog, bundledVitestVersion) {
  const mismatches = [];

  for (const [name, version] of catalog) {
    // @vitest/* だけを対象にします。vite-plus 自身や vite は同梱物ではないため、catalog 側が先行しても問題ありません。
    if (!VITEST_SCOPED_PACKAGE.test(name) || version === bundledVitestVersion) {
      continue;
    }

    mismatches.push({
      name,
      version,
      expected: bundledVitestVersion,
    });
  }

  return mismatches.toSorted((left, right) => (left.name < right.name ? -1 : 1));
}

function alignCatalogContent(content, catalog, bundledVitestVersion) {
  const targets = new Set(
    findVersionMismatches(catalog, bundledVitestVersion).map((mismatch) => mismatch.name),
  );

  if (targets.size === 0) {
    return {
      content,
      replaced: 0,
    };
  }

  let inCatalog = false;
  let replaced = 0;
  const next = content
    .split(/\r?\n/u)
    .map((line) => {
      if (!inCatalog) {
        inCatalog = /^catalog:/u.test(line);

        return line;
      }

      if (/^\S/u.test(line)) {
        inCatalog = false;

        return line;
      }

      const match = /^(?<head> {2}(?<name>[^:]+?) *: *)(?<version>\S+)(?<tail>.*)$/u.exec(line);

      if (match === null || !targets.has(unquote(match.groups.name))) {
        return line;
      }

      replaced += 1;

      return `${match.groups.head}${bundledVitestVersion}${match.groups.tail}`;
    })
    .join("\n");

  return {
    content: next,
    replaced,
  };
}

function main() {
  const { fix } = parseArgs(process.argv.slice(2));
  let vitePlusPackage;

  try {
    vitePlusPackage = JSON.parse(readFileSync(VITE_PLUS_PACKAGE_PATH, "utf8"));
  } catch (error) {
    console.error(
      `${VITE_PLUS_PACKAGE_PATH}: vite-plus の package.json を読み取れません。pnpm install を先に実行してください。${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;

    return;
  }

  const bundledVitestVersion = readBundledVitestVersion(vitePlusPackage);

  if (bundledVitestVersion === undefined) {
    console.error(
      `${VITE_PLUS_PACKAGE_PATH}: vite-plus が同梱する vitest の版を特定できませんでした。`,
    );
    process.exitCode = 1;

    return;
  }

  const catalogPath = join(ROOT, "pnpm-workspace.yaml");
  const content = readFileSync(catalogPath, "utf8");
  const catalog = readCatalog(catalogPath);

  if (catalog.size === 0) {
    console.error(
      `${catalogPath}: catalog が見つかりません。pnpm-workspace.yaml の catalog に @vitest/* を定義してください。`,
    );
    process.exitCode = 1;

    return;
  }

  const mismatches = findVersionMismatches(catalog, bundledVitestVersion);

  if (mismatches.length === 0) {
    console.log(
      `catalog の @vitest/* は vite-plus 同梱の vitest@${bundledVitestVersion} と一致しています。`,
    );

    return;
  }

  if (fix) {
    const { content: aligned, replaced } = alignCatalogContent(
      content,
      catalog,
      bundledVitestVersion,
    );

    writeFileSync(catalogPath, aligned);
    console.log(
      `${catalogPath}: @vitest/* を vite-plus 同梱の vitest@${bundledVitestVersion} に合わせました（${replaced} 件）。pnpm install でロックファイルを更新してください。`,
    );

    return;
  }

  console.error(
    `catalog の @vitest/* が vite-plus@${vitePlusPackage.version} 同梱の vitest@${bundledVitestVersion} と一致しません。`,
  );
  console.error(
    "カバレッジプロバイダーの版がテストランナーとずれると、vitest は警告だけでテストを実行し、信頼できないカバレッジを出力します。vite-plus は同梱する vitest の版を固定するため、@vitest/* は vite-plus と同時にしか更新できません。",
  );

  for (const { name, version, expected } of mismatches) {
    console.error(`  ${name}: ${version}（期待値: ${expected}）`);
  }

  console.error("--fix を付けると catalog を同梱版に合わせます。");

  process.exitCode = 1;
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

export { parseArgs, alignCatalogContent, findVersionMismatches, readBundledVitestVersion };
