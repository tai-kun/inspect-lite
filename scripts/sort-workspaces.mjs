#!/usr/bin/env node

import { promises as fs } from "node:fs";
import path from "node:path";

import { topologicalOrder } from "./lib/topological-order.mjs";
import { listDependencyEntries } from "./lib/workspace-graph.mjs";

function printHelp() {
  console.log(`package.json の workspaces をトポロジカル順に並べ替えます。

使い方:
  node scripts/sort-workspaces.mjs [--fix] [--root <dir>]

オプション:
  --fix         順序が変わる場合に package.json を書き換えます。
                指定しない場合は検証のみを行い、不一致時に終了コード 1 を返します。
  --root <dir>  package.json のあるリポジトリーのルートです（既定値: カレントディレクトリー）。
  -h, --help    このヘルプを表示します。`);
}

function parseArgs(argv) {
  const args = {
    fix: false,
    root: process.cwd(),
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === "--fix") {
      args.fix = true;
    } else if (arg === "--root") {
      const value = argv[++i];

      if (value === undefined || value === "") {
        throw new Error("--root の値が指定されていません。");
      }

      args.root = path.resolve(value);
    } else if (arg === "-h" || arg === "--help") {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`不明な引数です: ${arg}`);
    }
  }

  return args;
}

async function expandPattern(root, pattern) {
  if (!pattern.includes("*")) {
    return [pattern];
  }

  // `packages/*` のように 1 階層のパス要素内の `*` に対応します。
  const segments = pattern.split("/");
  const starIndex = segments.findIndex((s) => s.includes("*"));
  const baseDir = path.join(root, ...segments.slice(0, starIndex));
  const rest = segments.slice(starIndex);
  const entries = await fs.readdir(baseDir, { withFileTypes: true });
  const results = [];
  const regex = new RegExp(
    `^${rest[0].replaceAll(/[.+^${}()|[\]\\]/gu, String.raw`\$&`).replaceAll("*", "[^/]*")}$`,
    "u",
  );

  for (const entry of entries) {
    if (!entry.isDirectory() || !regex.test(entry.name)) {
      continue;
    }

    if (rest.length === 1) {
      results.push(path.relative(root, path.join(baseDir, entry.name)));
    } else {
      const subPattern = [entry.name, ...rest.slice(1)].join("/");
      const baseRel = path.relative(root, baseDir);
      const prefix = baseRel === "" ? "" : `${baseRel}/`;

      for (const sub of await expandPattern(root, `${prefix}${subPattern}`)) {
        results.push(sub);
      }
    }
  }

  const confirmed = [];

  for (const dir of results) {
    try {
      await fs.access(path.join(root, dir, "package.json"));
      confirmed.push(dir);
    } catch {
      // パッケージのディレクトリーではないため対象外にします。
    }
  }

  return confirmed;
}

async function main() {
  const { fix, root } = parseArgs(process.argv.slice(2));
  const rootPkgPath = path.join(root, "package.json");
  const rootPkg = JSON.parse(await fs.readFile(rootPkgPath, "utf8"));

  if (!Array.isArray(rootPkg.workspaces)) {
    throw new TypeError("ルートの package.json に `workspaces` 配列がありません。");
  }

  const original = [...rootPkg.workspaces];

  // 配列の書式を保てるよう元の要素を覚えつつ、glob を含む workspace は実ディレクトリーに展開します。
  const dirs = [];

  for (const pattern of original) {
    const expanded = await expandPattern(root, pattern);

    if (expanded.length === 0) {
      console.warn(`警告: workspace "${pattern}" が何にも一致しないため、そのまま残します。`);
      dirs.push(pattern);
    } else {
      dirs.push(...expanded);
    }
  }

  const nameByDir = new Map();
  const depsByDir = new Map();

  for (const dir of new Set(dirs)) {
    let pkg;

    try {
      pkg = JSON.parse(await fs.readFile(path.join(root, dir, "package.json"), "utf8"));
    } catch {
      console.warn(`警告: ${dir}/package.json を読み取れないため、そのまま残します。`);
      continue;
    }

    if (typeof pkg.name !== "string") {
      console.warn(`警告: ${dir}/package.json に name がないため、そのまま残します。`);
      continue;
    }

    nameByDir.set(dir, pkg.name);
    const depNames = new Set();

    for (const { name } of listDependencyEntries(pkg)) {
      depNames.add(name);
    }

    depsByDir.set(dir, depNames);
  }

  const packages = [...depsByDir].flatMap(([dir, dependencyNames]) => {
    const name = nameByDir.get(dir);

    return name === undefined
      ? []
      : [
          {
            dir,
            name,
            dependencyNames,
          },
        ];
  });
  const sorted = topologicalOrder(packages);

  const sortedSet = new Set(sorted);
  const passthrough = original.filter((dir) => !sortedSet.has(dir));
  const next = [...sorted, ...passthrough];

  // `original` は glob を含むことがあり `next` は実ディレクトリーですが、glob を使わない場合は同じ集合になるためそのまま比較できます。
  const changed = next.length !== original.length || next.some((dir, i) => dir !== original[i]);

  if (!changed) {
    console.log("workspaces は既にトポロジカル順です。");

    return;
  }

  if (!fix) {
    console.error("workspaces がトポロジカル順になっていません。");
    console.error(`期待値: ${JSON.stringify(next)}`);
    console.error("--fix を付けて実行すると package.json を書き換えます。");
    process.exit(1);
  }

  rootPkg.workspaces = next;
  await fs.writeFile(rootPkgPath, `${JSON.stringify(rootPkg, null, 2)}\n`);
  console.log("workspaces をトポロジカル順に並べ替えました。");
}

await main();
