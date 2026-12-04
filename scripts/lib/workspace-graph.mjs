import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DEPENDENCY_KEYS = Object.freeze([
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
]);

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(
      `${path}: JSON を読み取れません。${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

function normalizeWorkspaceDir(dir) {
  return dir
    .replaceAll("\\", "/")
    .replace(/^\.\/+/u, "")
    .replace(/\/+$/u, "");
}

function escapeRegExp(value) {
  return value.replaceAll(/[.+^${}()|[\]\\]/gu, String.raw`\$&`);
}

function expandWorkspacePattern(root, pattern) {
  const normalized = normalizeWorkspaceDir(pattern);

  if (!normalized.includes("*")) {
    return [normalized];
  }

  const segments = normalized.split("/");
  const starIndex = segments.findIndex((segment) => segment.includes("*"));

  if (starIndex < 0) {
    return [normalized];
  }

  const base = join(root, ...segments.slice(0, starIndex));

  if (!existsSync(base)) {
    return [];
  }

  const starSegment = segments[starIndex] ?? "";
  const rest = segments.slice(starIndex + 1);
  const matcher = new RegExp(`^${escapeRegExp(starSegment).replaceAll("*", "[^/]*")}$`, "u");
  const results = [];

  for (const entry of readdirSync(base, { withFileTypes: true })) {
    if (!entry.isDirectory() || !matcher.test(entry.name)) {
      continue;
    }

    const next = [...segments.slice(0, starIndex), entry.name, ...rest].join("/");

    if (rest.length === 0) {
      results.push(next);
    } else {
      results.push(...expandWorkspacePattern(root, next));
    }
  }

  return results.toSorted((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

function readWorkspaceEntries(root) {
  const rootPackagePath = join(root, "package.json");
  const rootPackage = readJson(rootPackagePath);

  if (
    typeof rootPackage !== "object" ||
    rootPackage === null ||
    Array.isArray(rootPackage) ||
    !Array.isArray(rootPackage.workspaces)
  ) {
    throw new Error(`${rootPackagePath}: workspaces が配列ではありません。`);
  }

  const entries = [];

  for (const pattern of rootPackage.workspaces) {
    if (typeof pattern !== "string") {
      throw new TypeError(
        `${rootPackagePath}: workspaces に文字列でない要素があります。明示的なディレクトリーを指定してください。`,
      );
    }

    const dirs = expandWorkspacePattern(root, pattern);

    if (dirs.length === 0) {
      const dir = normalizeWorkspaceDir(pattern);
      entries.push({
        dir,
        path: join(root, dir, "package.json"),
        missing: true,
        pattern,
      });

      continue;
    }

    for (const dir of dirs) {
      const path = join(root, dir, "package.json");

      if (!existsSync(path)) {
        entries.push({
          dir,
          path,
          missing: true,
          pattern,
        });
        continue;
      }

      const data = readJson(path);

      if (typeof data !== "object" || data === null || Array.isArray(data)) {
        throw new Error(`${path}: package.json の内容がオブジェクトではありません。`);
      }

      entries.push({
        dir,
        data,
        name: typeof data.name === "string" ? data.name : undefined,
        path,
        missing: false,
        pattern,
      });
    }
  }

  return {
    entries,
    rootPackage,
  };
}

/**
 * package.json の全依存セクションを、出現順の `{ name, spec }` 一覧に展開します。
 * 同じ名前が複数セクションにあっても、それぞれ別の要素として返します。
 * @param {unknown} packageData package.json を解析した値です。
 * @returns {{ name: string, spec: unknown }[]} 依存パッケージ名と依存範囲の一覧です。
 */
function listDependencyEntries(packageData) {
  if (typeof packageData !== "object" || packageData === null || Array.isArray(packageData)) {
    return [];
  }

  const entries = [];

  for (const key of DEPENDENCY_KEYS) {
    const deps = packageData[key];

    if (typeof deps !== "object" || deps === null || Array.isArray(deps)) {
      continue;
    }

    for (const [name, spec] of Object.entries(deps)) {
      entries.push({
        name,
        spec,
      });
    }
  }

  return entries;
}

function internalDependencyNames(entry, byName) {
  const data = entry.data;

  if (data === undefined) {
    return [];
  }

  const names = new Set();

  for (const { name } of listDependencyEntries(data)) {
    if (byName.has(name)) {
      names.add(name);
    }
  }

  return [...names].toSorted((a, b) => a.localeCompare(b));
}

function collectTransitiveDependencies(entries, targetDir) {
  const byName = new Map();
  const byDir = new Map();

  for (const entry of entries) {
    if (entry.missing || entry.name === undefined) {
      continue;
    }

    if (byName.has(entry.name)) {
      throw new Error(`ワークスペース名 ${entry.name} が重複しています。`);
    }

    byName.set(entry.name, entry);
    byDir.set(normalizeWorkspaceDir(entry.dir), entry);
  }

  const normalizedTarget = normalizeWorkspaceDir(targetDir);
  const target = byDir.get(normalizedTarget);

  if (target === undefined) {
    throw new Error(`ワークスペース ${targetDir} が見つかりません。`);
  }

  const order = [];
  const visiting = new Set();
  const visited = new Set();

  function visit(entry) {
    const name = entry.name;

    if (name === undefined || visited.has(name)) {
      return;
    }

    if (visiting.has(name)) {
      throw new Error(`ワークスペースの循環依存を検出しました: ${name}`);
    }

    visiting.add(name);

    for (const dependencyName of internalDependencyNames(entry, byName)) {
      const dependency = byName.get(dependencyName);

      if (dependency !== undefined) {
        visit(dependency);
      }
    }

    visiting.delete(name);
    visited.add(name);
    order.push(entry);
  }

  visit(target);
  order.pop();

  return order;
}

export {
  readJson,
  DEPENDENCY_KEYS,
  readWorkspaceEntries,
  listDependencyEntries,
  normalizeWorkspaceDir,
  expandWorkspacePattern,
  internalDependencyNames,
  collectTransitiveDependencies,
};
