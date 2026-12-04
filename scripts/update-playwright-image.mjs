#!/usr/bin/env node

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { isMainModule } from "./lib/main-module.mjs";
import { readCatalogVersion } from "./lib/pnpm-catalog.mjs";
import { parseFixFlag as parseArgs } from "./lib/run-command.mjs";

const ROOT = resolve(import.meta.dirname, "..");

function readCatalogPlaywrightVersion(root) {
  const path = join(root, "pnpm-workspace.yaml");
  const version = readCatalogVersion(path, "playwright");

  if (version === undefined || !/^\d+\.\d+\.\d+$/u.test(version)) {
    throw new Error(`${path}: catalog の playwright の版が見つかりません。`);
  }

  return version;
}

function playwrightImageRef(version) {
  return `mcr.microsoft.com/playwright:v${version}-noble`;
}

function updateWorkflowImage(content, version) {
  const ref = playwrightImageRef(version);
  const pattern = /mcr\.microsoft\.com\/playwright:v[^-"'\s]+-noble/gu;
  let replaced = 0;
  let found = 0;
  const next = content.replaceAll(pattern, (matched) => {
    found += 1;

    if (matched === ref) {
      return matched;
    }

    replaced += 1;

    return ref;
  });

  return {
    found,
    content: next,
    replaced,
  };
}

function main() {
  const { fix } = parseArgs(process.argv.slice(2));
  const version = readCatalogPlaywrightVersion(ROOT);
  const workflowsDir = join(ROOT, ".github", "workflows");
  let total = 0;
  let mismatched = 0;

  for (const name of readdirSync(workflowsDir).toSorted()) {
    if (!name.endsWith(".yml")) {
      continue;
    }

    const path = join(workflowsDir, name);
    const { found, content, replaced } = updateWorkflowImage(readFileSync(path, "utf8"), version);
    total += found;

    if (replaced === 0) {
      continue;
    }

    if (!fix) {
      mismatched += replaced;
      console.error(`${path}: ${playwrightImageRef(version)} と一致しません（${replaced} 件）。`);
      continue;
    }

    writeFileSync(path, content);
    console.log(`${path}: ${playwrightImageRef(version)} に更新しました（${replaced} 件）。`);
  }

  if (!fix) {
    if (mismatched > 0) {
      console.error(`Playwright イメージの参照が ${mismatched} 件一致しません。`);
      process.exitCode = 1;

      return;
    }

    console.log(`イメージ参照は ${playwrightImageRef(version)} と一致しています。`);

    return;
  }

  if (total === 0) {
    console.log("更新対象のイメージ参照はありません。");
  } else {
    console.log(`イメージ参照は ${playwrightImageRef(version)} と一致しています。`);
  }
}

if (isMainModule(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

export { parseArgs, playwrightImageRef, updateWorkflowImage, readCatalogPlaywrightVersion };
