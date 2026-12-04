#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve, basename } from "node:path";

import { appendOutputs } from "../lib/github-actions.mjs";
import { isMainModule } from "../lib/main-module.mjs";
import { isPrivatePackage } from "../lib/package-data.mjs";
import { TEMPLATE_WEBSITE_DIR } from "../lib/template-constants.mjs";
import {
  readWorkspaceEntries,
  listDependencyEntries,
  normalizeWorkspaceDir,
} from "../lib/workspace-graph.mjs";

const ROOT = resolve(import.meta.dirname, "../..");
const ZERO_SHA = "0000000000000000000000000000000000000000";
const GIT_MAX_BUFFER = 10 * 1024 * 1024;

const IGNORED_PREFIXES = ["website/", "scripts/release/", ".vite-hooks/", "skills/"];

const IGNORED_EXACT = new Set([
  ".gitignore",
  ".ncurc.yml",
  "LICENSE",
  "skills-lock.json",
  ".github/workflows/pages.yml",
  ".github/workflows/release.yml",
  ".github/workflows/update.yml",
  "scripts/build-workspace-dependencies.mjs",
  "scripts/check-licenses.mjs",
  "scripts/check-osv.mjs",
  "scripts/check-vitest-consistency.mjs",
  "scripts/check-workspaces.mjs",
  "scripts/ci/create-update-issue.mjs",
  "scripts/ci/install-playwright.mjs",
  "scripts/sort-workspaces.mjs",
  "scripts/update-node-version.mjs",
  "scripts/update-playwright-image.mjs",
]);

function isIgnoredForPackages(file) {
  if (IGNORED_EXACT.has(file)) {
    return true;
  }

  if (IGNORED_PREFIXES.some((prefix) => file.startsWith(prefix))) {
    return true;
  }

  return file.endsWith(".md") || file.endsWith(".mdx") || file.endsWith(".code-workspace");
}

function isModuleGraphFile(file, packageDir) {
  return file.startsWith(`${packageDir}/src/`) || file.startsWith(`${packageDir}/tests/`);
}

function resolveChangeContext(env = process.env, cwd = ROOT) {
  const eventName = env.EVENT_NAME;

  try {
    let baseRef;
    let diffArgs;

    if (eventName === "pull_request" && env.PR_BASE_SHA) {
      baseRef = execFileSync("git", ["merge-base", env.PR_BASE_SHA, "HEAD"], {
        cwd,
        encoding: "utf8",
      }).trim();
      diffArgs = [
        "-c",
        "core.quotepath=false",
        "diff",
        "--name-only",
        "--no-renames",
        `${env.PR_BASE_SHA}...HEAD`,
      ];
    } else if (eventName === "push" && env.PUSH_BEFORE_SHA && env.PUSH_BEFORE_SHA !== ZERO_SHA) {
      baseRef = env.PUSH_BEFORE_SHA;
      diffArgs = [
        "-c",
        "core.quotepath=false",
        "diff",
        "--name-only",
        "--no-renames",
        env.PUSH_BEFORE_SHA,
        "HEAD",
      ];
    } else {
      return {
        baseRef: null,
        changedFiles: null,
      };
    }

    const output = execFileSync("git", diffArgs, {
      cwd,
      encoding: "utf8",
      maxBuffer: GIT_MAX_BUFFER,
    }).trim();

    return {
      baseRef: baseRef === "" ? null : baseRef,
      changedFiles: output === "" ? [] : output.split("\n"),
    };
  } catch (error) {
    console.error(
      `変更ファイルの取得に失敗したため全パッケージを対象にします: ${error instanceof Error ? error.message : String(error)}`,
    );

    return {
      baseRef: null,
      changedFiles: null,
    };
  }
}

function getChangedFiles(env = process.env, cwd = ROOT) {
  return resolveChangeContext(env, cwd).changedFiles;
}

function collectTestPackages(entries) {
  const packages = [];

  for (const entry of entries) {
    const dir = normalizeWorkspaceDir(entry.dir);

    if (dir === TEMPLATE_WEBSITE_DIR) {
      continue;
    }

    if (entry.missing) {
      throw new Error(`${entry.path}: package.json が見つかりません。`);
    }

    packages.push({
      data: entry.data,
      name: basename(dir),
      directory: dir,
      packageName: entry.name,
    });
  }

  if (packages.length === 0) {
    throw new Error("CI のテスト対象ワークスペースがありません。");
  }

  return packages;
}

function buildReverseDependencyMap(packages) {
  const byPackageName = new Map();

  for (const pkg of packages) {
    if (typeof pkg.packageName === "string") {
      byPackageName.set(pkg.packageName, pkg.directory);
    }
  }

  const reverseDeps = new Map(packages.map((pkg) => [pkg.directory, new Set()]));

  for (const pkg of packages) {
    for (const { name } of listDependencyEntries(pkg.data)) {
      const depDir = byPackageName.get(name);

      if (depDir !== undefined) {
        reverseDeps.get(depDir).add(pkg.directory);
      }
    }
  }

  return reverseDeps;
}

function selectAffectedPackages(entries, changedFiles, baseRef = null) {
  const packages = collectTestPackages(entries);
  const reverseDeps = buildReverseDependencyMap(packages);
  const affectedDirs = new Set();
  const fullTestDirs = new Set();
  let runAll = changedFiles === null;

  if (!runAll) {
    for (const file of changedFiles) {
      const matched = packages.find(
        (pkg) => file === pkg.directory || file.startsWith(`${pkg.directory}/`),
      );

      if (matched !== undefined) {
        affectedDirs.add(matched.directory);

        if (!isModuleGraphFile(file, matched.directory)) {
          fullTestDirs.add(matched.directory);
        }
      } else if (!isIgnoredForPackages(file)) {
        runAll = true;
        break;
      }
    }
  }

  if (runAll) {
    for (const pkg of packages) {
      affectedDirs.add(pkg.directory);
    }
  } else {
    const queue = [...affectedDirs];

    while (queue.length > 0) {
      const dir = queue.pop();

      for (const dependentDir of reverseDeps.get(dir) ?? []) {
        fullTestDirs.add(dependentDir);

        if (!affectedDirs.has(dependentDir)) {
          affectedDirs.add(dependentDir);
          queue.push(dependentDir);
        }
      }
    }
  }

  return packages
    .filter((pkg) => affectedDirs.has(pkg.directory))
    .map((pkg) => ({
      name: pkg.name,
      directory: pkg.directory,
      changedRef: !runAll && baseRef !== null && !fullTestDirs.has(pkg.directory) ? baseRef : "",
    }));
}

function defaultHasBrowserConfig(dir) {
  return existsSync(join(ROOT, dir, ".config", "vite.browser.config.ts"));
}

function buildMatrixOutputs(
  entries,
  changedFiles,
  hasBrowserConfig = defaultHasBrowserConfig,
  baseRef = null,
) {
  const selected = selectAffectedPackages(entries, changedFiles, baseRef);
  const entryByDir = new Map(entries.map((entry) => [normalizeWorkspaceDir(entry.dir), entry]));
  const serverOnlyPackages = [];
  const browserCapablePackages = [];
  const publishableDirectories = [];

  for (const pkg of selected) {
    if (hasBrowserConfig(pkg.directory)) {
      browserCapablePackages.push(pkg);
    } else {
      serverOnlyPackages.push(pkg);
    }

    const entry = entryByDir.get(pkg.directory);
    if (entry !== undefined && !isPrivatePackage(entry.data)) {
      publishableDirectories.push(pkg.directory);
    }
  }

  return {
    run_package: String(publishableDirectories.length > 0),
    server_only_matrix: JSON.stringify({ package: serverOnlyPackages }),
    package_directories: JSON.stringify(publishableDirectories),
    run_server_only_tests: String(serverOnlyPackages.length > 0),
    browser_capable_matrix: JSON.stringify({ package: browserCapablePackages }),
    run_browser_capable_tests: String(browserCapablePackages.length > 0),
  };
}

function main() {
  const { entries } = readWorkspaceEntries(ROOT);
  const { baseRef, changedFiles } = resolveChangeContext();
  const outputs = buildMatrixOutputs(entries, changedFiles, defaultHasBrowserConfig, baseRef);
  appendOutputs(outputs);
}

if (isMainModule(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

export {
  getChangedFiles,
  buildMatrixOutputs,
  isIgnoredForPackages,
  resolveChangeContext,
  selectAffectedPackages,
};
