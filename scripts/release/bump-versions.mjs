#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import { isMainModule } from "../lib/main-module.mjs";
import { parseReleaseList } from "../lib/release-list.mjs";

const ROOT = resolve(import.meta.dirname, "..", "..");

function main() {
  const list = process.env.LIST;

  if (list === undefined) {
    throw new Error("環境変数 LIST が設定されていません。");
  }

  for (const entry of parseReleaseList(list)) {
    if (entry.dir === "" || !existsSync(join(ROOT, entry.dir, "package.json"))) {
      continue;
    }

    console.log(`${entry.name} のバージョンを ${entry.version} に更新します。`);

    const result = spawnSync(
      "pnpm",
      ["version", entry.version, "--no-git-tag-version", "--allow-same-version", "--no-git-checks"],
      {
        cwd: join(ROOT, entry.dir),
        stdio: "inherit",
      },
    );

    if (result.error !== undefined) {
      throw new Error(
        `${entry.name} のバージョン更新を起動できませんでした。${result.error.message}`,
        {
          cause: result.error,
        },
      );
    }

    if (result.status !== 0) {
      throw new Error(`${entry.name} のバージョン更新に失敗しました。`);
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
