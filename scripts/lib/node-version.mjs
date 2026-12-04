import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../..");
const DEFAULT_NODE_RANGE = "^22.23.5 || ^24.22.3 || ^26.13.1 || >=27.0.0";
const DEFAULT_RECOMMENDED_MAJOR = 24;

function parseSemver(version) {
  if (typeof version !== "string") {
    return null;
  }

  const parts = version.split(".");

  if (parts.length !== 3) {
    return null;
  }

  const [majorText, minorText, patchText] = parts;

  if (!/^\d+$/u.test(majorText) || !/^\d+$/u.test(minorText) || !/^\d+$/u.test(patchText)) {
    return null;
  }

  return {
    major: Number(majorText),
    minor: Number(minorText),
    patch: Number(patchText),
  };
}

function compareSemver(left, right) {
  if (left.major !== right.major) {
    return left.major < right.major ? -1 : 1;
  }

  if (left.minor !== right.minor) {
    return left.minor < right.minor ? -1 : 1;
  }

  if (left.patch !== right.patch) {
    return left.patch < right.patch ? -1 : 1;
  }

  return 0;
}

function parseNodeRange(range) {
  if (typeof range !== "string" || range.trim() === "") {
    return [];
  }

  const clauses = [];

  for (const raw of range.split("||")) {
    const trimmed = raw.trim();
    const match = /^(?<op>\^|>=)(?<version>\d+\.\d+\.\d+)$/u.exec(trimmed);

    if (match?.groups === undefined) {
      return [];
    }

    const parsed = parseSemver(match.groups.version);

    if (parsed === null) {
      return [];
    }

    clauses.push({
      op: match.groups.op,
      version: match.groups.version,
      ...parsed,
    });
  }

  return clauses;
}

function satisfiesNodeRange(version, range) {
  const parsed = parseSemver(version);

  if (parsed === null) {
    return false;
  }

  const clauses = parseNodeRange(range);

  if (clauses.length === 0) {
    return false;
  }

  return clauses.some((clause) => {
    if (clause.op === "^") {
      return parsed.major === clause.major && compareSemver(parsed, clause) >= 0;
    }

    return compareSemver(parsed, clause) >= 0;
  });
}

function formatSupportedNodeSummary(range, recommendedMajor = DEFAULT_RECOMMENDED_MAJOR) {
  const clauses = parseNodeRange(range);

  if (clauses.length === 0) {
    return `Node.js ${range} が必要です。`;
  }

  const parts = clauses.map((clause) => {
    if (clause.op === "^") {
      return `${clause.version} 以上の ${clause.major} 系`;
    }

    if (clause.minor === 0 && clause.patch === 0) {
      return `${clause.major} 系以上`;
    }

    return `${clause.version} 以上`;
  });

  const joined =
    parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join("、")}、または ${parts.at(-1)}`;

  return `Node.js は ${joined}が必要です（${recommendedMajor} 系を推奨）。`;
}

function readRootNodeRange(root = ROOT) {
  try {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    const range = pkg?.engines?.node;

    if (typeof range === "string" && parseNodeRange(range).length > 0) {
      return range;
    }
  } catch {
    // 読み取れない場合は既定範囲にフォールバックする
  }

  return DEFAULT_NODE_RANGE;
}

function readRecommendedNodeMajor(root = ROOT) {
  try {
    const content = readFileSync(join(root, ".config", "mise.toml"), "utf8");
    const match = /^\s*node\s*=\s*"(?<major>\d+)(?:\.\d+\.\d+)?"/mu.exec(content);

    if (match?.groups?.major !== undefined) {
      return Number(match.groups.major);
    }
  } catch {
    // 読み取れない場合は既定メジャー版にフォールバックする
  }

  return DEFAULT_RECOMMENDED_MAJOR;
}

const SUPPORTED_NODE_RANGE = readRootNodeRange();
const SUPPORTED_NODE_MESSAGE = formatSupportedNodeSummary(
  SUPPORTED_NODE_RANGE,
  readRecommendedNodeMajor(),
);

function isSupportedVersion(version, range = SUPPORTED_NODE_RANGE) {
  return satisfiesNodeRange(version, range);
}

function assertSupportedNodeVersion(version = process.versions.node, range = SUPPORTED_NODE_RANGE) {
  if (!isSupportedVersion(version, range)) {
    const message =
      range === SUPPORTED_NODE_RANGE
        ? SUPPORTED_NODE_MESSAGE
        : formatSupportedNodeSummary(range, readRecommendedNodeMajor());

    throw new Error(message);
  }
}

export {
  parseSemver,
  compareSemver,
  parseNodeRange,
  readRootNodeRange,
  isSupportedVersion,
  satisfiesNodeRange,
  SUPPORTED_NODE_RANGE,
  SUPPORTED_NODE_MESSAGE,
  readRecommendedNodeMajor,
  assertSupportedNodeVersion,
  formatSupportedNodeSummary,
};
