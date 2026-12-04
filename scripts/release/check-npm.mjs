#!/usr/bin/env node

import { spawnSync } from "node:child_process";

import { isMainModule } from "../lib/main-module.mjs";
import { parseReleaseList } from "../lib/release-list.mjs";

function existsOnNpm(spec) {
  const result = spawnSync("npm", ["view", spec, "version"], { stdio: "pipe" });

  if (result.error !== undefined) {
    throw new Error(`npm view ${spec} を起動できませんでした。${result.error.message}`, {
      cause: result.error,
    });
  }

  return result.status === 0;
}

function main() {
  const list = process.env.LIST;

  if (list === undefined) {
    throw new Error("環境変数 LIST が設定されていません。");
  }

  for (const entry of parseReleaseList(list)) {
    if (existsOnNpm(`${entry.name}@${entry.version}`)) {
      console.log(
        `::error::${entry.name}@${entry.version} は npm レジストリーにすでに存在します。`,
      );
      throw new Error(`${entry.name}@${entry.version} は npm レジストリーにすでに存在します。`);
    }

    if (!existsOnNpm(entry.name)) {
      console.log(
        `::error::${entry.name} は npm レジストリーに存在しません。初回のみ手動で公開してください。`,
      );
      console.log(`::error::npx setup-npm-trusted-publish ${entry.name}`);
      throw new Error(
        `${entry.name} は npm レジストリーに存在しません。初回のみ手動で公開してください。`,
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

export { parseReleaseList };
