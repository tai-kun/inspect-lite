#!/usr/bin/env node

import { spawnSync, execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { requiredEnv } from "../lib/environment.mjs";
import { appendOutputs } from "../lib/github-actions.mjs";
import { isMainModule } from "../lib/main-module.mjs";

const ROOT = resolve(import.meta.dirname, "..", "..");

function changelogHeading(count, version, firstTag) {
  if (count > 1) {
    return `v${version}`;
  }

  return firstTag;
}

function tagPackageName(firstTag) {
  const index = firstTag.lastIndexOf("@");

  if (index < 0) {
    return firstTag;
  }

  return firstTag.slice(0, index);
}

function findPreviousTag(packageName) {
  const result = spawnSync(
    "git",
    ["describe", "--tags", "--abbrev=0", "--match", `${packageName}@*`, "HEAD"],
    {
      cwd: ROOT,
      stdio: "pipe",
      encoding: "utf8",
    },
  );

  if (result.status !== 0) {
    return "";
  }

  return result.stdout.trim();
}

function main() {
  const firstTag = requiredEnv("FIRST_TAG");
  const releaseVersion = requiredEnv("RELEASE_VERSION");
  const releaseCountText = requiredEnv("RELEASE_COUNT");
  const repository = requiredEnv("GITHUB_REPOSITORY");
  const runnerTemp = requiredEnv("RUNNER_TEMP");

  const releaseCount = Number.parseInt(releaseCountText, 10);

  if (Number.isNaN(releaseCount)) {
    throw new TypeError("環境変数 RELEASE_COUNT が数値ではありません。");
  }

  const heading = changelogHeading(releaseCount, releaseVersion, firstTag);
  const packageName = tagPackageName(firstTag);
  const previousTag = findPreviousTag(packageName);
  const body = execFileSync(
    process.execPath,
    [join(ROOT, "scripts", "release", "generate-changelog.mjs"), repository, firstTag, previousTag],
    { encoding: "utf8" },
  );
  const entry = `## ${heading}\n\n${body}\n`;
  writeFileSync(join(runnerTemp, "release-changelog.md"), entry);
  appendOutputs({ changelog: entry });
}

if (isMainModule(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

export { tagPackageName, changelogHeading };
