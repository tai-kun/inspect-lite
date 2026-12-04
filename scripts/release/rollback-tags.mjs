#!/usr/bin/env node

import { spawnSync } from "node:child_process";

import { isMainModule } from "../lib/main-module.mjs";
import { parseReleaseList } from "../lib/release-list.mjs";

function existsRemoteTag(tag) {
  const result = spawnSync(
    "git",
    ["ls-remote", "--exit-code", "--tags", "origin", `refs/tags/${tag}`],
    {
      stdio: "ignore",
    },
  );

  return result.status === 0;
}

function existsLocalTag(tag) {
  const result = spawnSync("git", ["rev-parse", tag], {
    stdio: "ignore",
  });

  return result.status === 0;
}

function existsRelease(tag) {
  const result = spawnSync("gh", ["release", "view", tag], {
    stdio: "ignore",
  });

  return result.status === 0;
}

function removeRelease(tag) {
  console.log(`${tag} の Release を削除します。`);

  const result = spawnSync("gh", ["release", "delete", tag, "--yes", "--cleanup-tag"], {
    stdio: "inherit",
  });

  if (result.status !== 0) {
    console.log(`::warning::${tag} の Release 削除に失敗しました。手動で確認してください。`);
  }
}

function removeRemoteTag(tag) {
  if (!existsRemoteTag(tag)) {
    console.log(`::notice::${tag} はリモートに存在しないため削除をスキップします。`);

    return;
  }

  console.log(`${tag} のタグを削除します。`);

  const result = spawnSync("git", ["push", "origin", `:refs/tags/${tag}`], {
    stdio: "inherit",
  });

  if (result.status !== 0) {
    console.log(`::warning::${tag} のリモートタグ削除に失敗しました。手動で確認してください。`);
  }
}

function removeLocalTag(tag) {
  if (!existsLocalTag(tag)) {
    return;
  }

  const result = spawnSync("git", ["tag", "-d", tag], {
    stdio: "inherit",
  });

  if (result.status !== 0) {
    console.log(`::warning::${tag} のローカルタグ削除に失敗しました。`);
  }
}

function listTags(text) {
  return parseReleaseList(text).map((entry) => `${entry.name}@${entry.version}`);
}

function main() {
  const listText = process.env.LIST ?? "";

  if (listText === "") {
    console.log("::notice::公開対象がないため削除をスキップします。");

    return;
  }

  const releaseTag = process.env.RELEASE_TAG ?? "";
  const releaseCountRaw = process.env.RELEASE_COUNT ?? "";
  const releaseCount = releaseCountRaw === "" ? "1" : releaseCountRaw;

  if (releaseTag !== "") {
    if (existsRelease(releaseTag)) {
      removeRelease(releaseTag);
    } else {
      console.log(`::notice::Release ${releaseTag} は存在しないため削除をスキップします。`);
    }
  }

  const tags = listTags(listText);

  for (const tag of tags) {
    removeRemoteTag(tag);
    removeLocalTag(tag);
  }

  if (Number(releaseCount) > 1 && releaseTag !== "") {
    removeRemoteTag(releaseTag);
    removeLocalTag(releaseTag);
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
