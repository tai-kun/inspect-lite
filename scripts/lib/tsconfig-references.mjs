import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { findJsonArrayProperty, collectJsonStringProperty } from "./jsonc-array.mjs";
import { ROOT } from "./project-paths.mjs";
import { readTextOrThrow } from "./read-text-or-throw.mjs";
import { ValidationError } from "./validation-error.mjs";

/**
 * @param {string} referencePath
 * @returns {string}
 */
function normalizeTsconfigReferencePath(referencePath) {
  return referencePath.replaceAll("\\", "/").replace(/^\.\//u, "").replace(/\/+$/u, "");
}

function compareStrings(a, b) {
  if (a < b) {
    return -1;
  }

  if (a > b) {
    return 1;
  }

  return 0;
}

function whitespaceLineIndent(content, index) {
  const lineStart = content.lastIndexOf("\n", index - 1) + 1;
  const prefix = content.slice(lineStart, index);

  return /^[ \t]*$/u.test(prefix) ? prefix : undefined;
}

function findFirstObjectToken(array) {
  for (let i = array.openTokenIndex + 1; i < array.closeTokenIndex; i++) {
    const token = array.tokens[i];

    if (token.type === "punct" && token.value === "{") {
      return token;
    }
  }
}

function renderReferencesArray(references, eol, itemIndent, closeIndent) {
  if (references.length === 0) {
    return "[]";
  }

  const entries = references.map(
    (reference) => `${itemIndent}{ "path": ${JSON.stringify(`./${reference}`)} }`,
  );

  return `[${eol}${entries.join(`,${eol}`)}${eol}${closeIndent}]`;
}

/**
 * @param {string[]} workspaceDirs
 * @param {string} [rootDir]
 * @returns {string[]}
 */
function expectedRootTsconfigReferences(workspaceDirs, rootDir = ROOT) {
  const normalized = new Set();

  if (existsSync(join(rootDir, ".config", "tsconfig.json"))) {
    normalized.add(".config/tsconfig.json");
  }

  for (const dir of workspaceDirs) {
    const reference = normalizeTsconfigReferencePath(dir);

    if (reference !== "" && existsSync(join(rootDir, reference, "tsconfig.json"))) {
      normalized.add(reference);
    }
  }

  return [...normalized].toSorted(compareStrings).map((reference) => `./${reference}`);
}

/**
 * @param {string} content
 * @param {string} [label]
 * @returns {string[]}
 */
function readTsconfigReferencePaths(content, label = "tsconfig.json") {
  const references = findJsonArrayProperty(content, "references");

  if (references === undefined) {
    throw new ValidationError(
      `${label}: "references" 配列が見つかりません。TypeScript の構成を確認してください。`,
    );
  }

  return collectJsonStringProperty(references, "path");
}

/**
 * @param {string} content
 * @param {string[]} referencePaths
 * @param {string} [label]
 * @returns {string}
 */
function rewriteTsconfigReferences(content, referencePaths, label = "tsconfig.json") {
  const references = findJsonArrayProperty(content, "references");

  if (references === undefined) {
    throw new ValidationError(
      `${label}: "references" 配列が見つかりません。TypeScript の構成を確認してください。`,
    );
  }

  const normalized = [
    ...new Set(
      referencePaths
        .map((referencePath) => normalizeTsconfigReferencePath(referencePath))
        .filter((referencePath) => referencePath !== ""),
    ),
  ].toSorted(compareStrings);

  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const keyToken = references.tokens[references.openTokenIndex - 2];
  const keyIndent = (keyToken && whitespaceLineIndent(content, keyToken.start)) ?? "";
  const closeIndent = whitespaceLineIndent(content, references.closeIndex) ?? keyIndent;
  const firstObject = findFirstObjectToken(references);
  const itemIndent =
    (firstObject && whitespaceLineIndent(content, firstObject.start)) ?? `${closeIndent}  `;
  const rendered = renderReferencesArray(normalized, eol, itemIndent, closeIndent);
  const original = content.slice(references.openIndex, references.closeIndex + 1);

  if (rendered === original) {
    return content;
  }

  return (
    content.slice(0, references.openIndex) + rendered + content.slice(references.closeIndex + 1)
  );
}

/**
 * @param {string[]} workspaceDirs
 * @param {string} [rootDir]
 * @returns {boolean}
 */
function syncRootTsconfigReferences(workspaceDirs, rootDir = ROOT) {
  const path = join(rootDir, "tsconfig.json");
  const content = readTextOrThrow(path, ValidationError);
  const references = expectedRootTsconfigReferences(workspaceDirs, rootDir);
  const next = rewriteTsconfigReferences(content, references, path);

  if (next === content) {
    return false;
  }

  try {
    writeFileSync(path, next);
  } catch (error) {
    throw new Error(
      `${path}: ファイルを書き込めません。${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  return true;
}

/**
 * @param {string[]} workspaceDirs
 * @param {string} [rootDir]
 */
function assertRootTsconfigReferencesMatch(workspaceDirs, rootDir = ROOT) {
  const path = join(rootDir, "tsconfig.json");
  const content = readTextOrThrow(path, ValidationError);
  const actual = new Set(
    readTsconfigReferencePaths(content, path).map((referencePath) =>
      normalizeTsconfigReferencePath(referencePath),
    ),
  );
  const expected = new Set(
    expectedRootTsconfigReferences(workspaceDirs, rootDir).map((referencePath) =>
      normalizeTsconfigReferencePath(referencePath),
    ),
  );
  const matches =
    actual.size === expected.size && [...expected].every((reference) => actual.has(reference));

  if (!matches) {
    throw new ValidationError(
      `${path}: references がワークスペース構成と一致しません。実際: ${JSON.stringify([...actual].toSorted(compareStrings))}、期待: ${JSON.stringify([...expected].toSorted(compareStrings))}`,
    );
  }
}

export {
  rewriteTsconfigReferences,
  readTsconfigReferencePaths,
  syncRootTsconfigReferences,
  expectedRootTsconfigReferences,
  normalizeTsconfigReferencePath,
  assertRootTsconfigReferencesMatch,
};
