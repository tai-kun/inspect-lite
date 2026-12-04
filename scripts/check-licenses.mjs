#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

import { isMainModule } from "./lib/main-module.mjs";

const ROOT = resolve(import.meta.dirname, "..");

const ALLOWED_LICENSES = new Set([
  "0BSD",
  "Apache-2.0",
  "BlueOak-1.0.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "CC-BY-4.0",
  "CC0-1.0",
  "ISC",
  "MIT",
  "MPL-2.0",
  "Python-2.0",
  "Unlicense",
  "Zlib",
]);

function printHelp() {
  console.log(`使い方: node scripts/check-licenses.mjs

pnpm licenses list --json を実行し、許可リスト外のライセンスを持つ依存関係がないか検証します。`);
}

function stripOuterParens(expr) {
  let text = expr.trim();

  while (text.startsWith("(") && text.endsWith(")")) {
    let depth = 0;
    let wrapsWhole = true;

    for (let i = 0; i < text.length; i += 1) {
      if (text[i] === "(") {
        depth += 1;
      } else if (text[i] === ")") {
        depth -= 1;
        if (depth === 0 && i < text.length - 1) {
          wrapsWhole = false;
          break;
        }
      }
    }

    if (!wrapsWhole) {
      break;
    }

    text = text.slice(1, -1).trim();
  }

  return text;
}

function splitTopLevel(expr, operator) {
  const parts = [];
  const token = ` ${operator} `;
  let depth = 0;
  let start = 0;

  for (let i = 0; i < expr.length; i += 1) {
    if (expr[i] === "(") {
      depth += 1;
    } else if (expr[i] === ")") {
      depth -= 1;
    } else if (depth === 0 && expr.slice(i, i + token.length) === token) {
      parts.push(expr.slice(start, i).trim());
      i += token.length - 1;
      start = i + 1;
    }
  }

  if (parts.length === 0) {
    return null;
  }

  parts.push(expr.slice(start).trim());

  return parts;
}

function isAllowedLicenseExpression(expression, allowed = ALLOWED_LICENSES) {
  if (typeof expression !== "string" || expression.trim() === "") {
    return false;
  }

  const expr = stripOuterParens(expression);

  if (expr === "") {
    return false;
  }

  const orParts = splitTopLevel(expr, "OR");

  if (orParts !== null) {
    return orParts.some((part) => isAllowedLicenseExpression(part, allowed));
  }

  const andParts = splitTopLevel(expr, "AND");

  if (andParts !== null) {
    return andParts.every((part) => isAllowedLicenseExpression(part, allowed));
  }

  const baseId = expr.split(/\s+WITH\s+/u)[0]?.trim() ?? "";

  return allowed.has(baseId);
}

function findLicenseViolations(licenseReport, allowed = ALLOWED_LICENSES) {
  const violations = [];

  if (typeof licenseReport !== "object" || licenseReport === null || Array.isArray(licenseReport)) {
    throw new Error("pnpm licenses list --json の出力がオブジェクトではありません。");
  }

  for (const [license, entries] of Object.entries(licenseReport)) {
    if (isAllowedLicenseExpression(license, allowed)) {
      continue;
    }

    const packages = Array.isArray(entries) ? entries : [];

    for (const entry of packages) {
      violations.push({
        name: entry?.name ?? "unknown",
        license,
        versions: Array.isArray(entry?.versions) ? entry.versions : [],
      });
    }
  }

  return violations.toSorted((a, b) => a.name.localeCompare(b.name, "en"));
}

function readPnpmLicenses(cwd = ROOT) {
  const result = spawnSync("pnpm", ["licenses", "list", "--json"], {
    cwd,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });

  if (result.error !== undefined) {
    throw new Error(`pnpm licenses list を起動できませんでした: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const detail = (result.stderr ?? "").trim();
    throw new Error(
      `pnpm licenses list が失敗しました（終了コード: ${result.status ?? "不明"}）。${detail === "" ? "" : `\n${detail}`}`,
    );
  }

  try {
    return JSON.parse(result.stdout);
  } catch (error) {
    throw new Error(
      `pnpm licenses list の JSON 出力を解釈できませんでした: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

function main() {
  const args = process.argv.slice(2);

  if (args.length === 1 && (args[0] === "-h" || args[0] === "--help")) {
    printHelp();

    return;
  }

  if (args.length > 0) {
    printHelp();
    throw new Error(`不明な引数です: ${args.join(" ")}`);
  }

  const report = readPnpmLicenses();
  const violations = findLicenseViolations(report);

  if (violations.length > 0) {
    console.error(`許可リスト外のライセンスが ${violations.length} 件検出されました:`);

    for (const item of violations) {
      const versionText = item.versions.length > 0 ? `@${item.versions.join(", ")}` : "";
      console.error(`  - ${item.name}${versionText}: ${item.license}`);
    }

    process.exitCode = 1;
    return;
  }

  const licenseNames = Object.keys(report).toSorted((a, b) => a.localeCompare(b, "en"));
  console.log(`依存パッケージのライセンスはすべて許可リスト内です（${licenseNames.join(", ")}）。`);
}

if (isMainModule(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

export { ALLOWED_LICENSES, findLicenseViolations, isAllowedLicenseExpression };
