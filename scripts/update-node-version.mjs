#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { isMainModule } from "./lib/main-module.mjs";
import {
  parseSemver,
  compareSemver,
  parseNodeRange,
  formatSupportedNodeSummary,
} from "./lib/node-version.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const SCHEDULE_URL = "https://raw.githubusercontent.com/nodejs/Release/main/schedule.json";
const DIST_INDEX_URL = "https://nodejs.org/dist/index.json";
const FETCH_TIMEOUT_MS = 15_000;
const DEFAULT_COOLDOWN_DAYS = 3;
const DEFAULT_EOL_WARNING_DAYS = 90;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const USAGE = `使い方: node scripts/update-node-version.mjs [オプション]

Node.js 公式のリリーススケジュール（schedule.json）とリリース一覧（index.json）を参照し、
EOL 対応およびセキュリティーパッチの適用状況を検証・更新します。

オプション:
  --fix                     .config/mise.toml・package.json・README.md を更新します
  --upgrade-lts             --fix 時に最新の Active LTS メジャー版へ切り替えます
  --cooldown-days=<日数>    通常リリースの待機日数（既定: ${DEFAULT_COOLDOWN_DAYS}、セキュリティーパッチは即時適用）
  --eol-warning-days=<日数> EOL までの猶予日数（既定: ${DEFAULT_EOL_WARNING_DAYS}）
  --help, -h                このヘルプを表示します
`;

function parseNonNegativeInt(raw, flagName) {
  if (!/^\d+$/u.test(raw)) {
    throw new Error(`${flagName} には 0 以上の整数を指定してください: ${raw}`);
  }

  return Number(raw);
}

function parseArgs(argv) {
  let fix = false;
  let upgradeLts = false;
  let cooldownDays = DEFAULT_COOLDOWN_DAYS;
  let eolWarningDays = DEFAULT_EOL_WARNING_DAYS;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--help" || arg === "-h") {
      return {
        fix,
        help: true,
        upgradeLts,
        cooldownDays,
        eolWarningDays,
      };
    }

    if (arg === "--fix") {
      fix = true;
      continue;
    }

    if (arg === "--upgrade-lts") {
      upgradeLts = true;
      continue;
    }

    if (arg.startsWith("--cooldown-days=")) {
      cooldownDays = parseNonNegativeInt(arg.slice("--cooldown-days=".length), "--cooldown-days");
      continue;
    }

    if (arg === "--cooldown-days") {
      const value = argv[index + 1];

      if (value === undefined) {
        throw new Error("--cooldown-days に値を指定してください。");
      }

      cooldownDays = parseNonNegativeInt(value, "--cooldown-days");
      index += 1;
      continue;
    }

    if (arg.startsWith("--eol-warning-days=")) {
      eolWarningDays = parseNonNegativeInt(
        arg.slice("--eol-warning-days=".length),
        "--eol-warning-days",
      );
      continue;
    }

    if (arg === "--eol-warning-days") {
      const value = argv[index + 1];

      if (value === undefined) {
        throw new Error("--eol-warning-days に値を指定してください。");
      }

      eolWarningDays = parseNonNegativeInt(value, "--eol-warning-days");
      index += 1;
      continue;
    }

    throw new Error(`不明な引数です: ${arg}`);
  }

  return {
    fix,
    help: false,
    upgradeLts,
    cooldownDays,
    eolWarningDays,
  };
}

function parseIsoDateUtc(dateText) {
  if (typeof dateText !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(dateText)) {
    return null;
  }

  const timestamp = Date.parse(`${dateText}T00:00:00Z`);

  return Number.isNaN(timestamp) ? null : timestamp;
}

function diffDaysUtc(fromDate, toDate) {
  const fromMs = parseIsoDateUtc(fromDate);
  const toMs = parseIsoDateUtc(toDate);

  if (fromMs === null || toMs === null) {
    return null;
  }

  return Math.floor((toMs - fromMs) / MS_PER_DAY);
}

function todayUtcIso(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function selectSupportedLtsLines(schedule, today) {
  const lines = [];

  for (const [key, entry] of Object.entries(schedule)) {
    const match = /^v(?<major>\d+)$/u.exec(key);

    if (match?.groups === undefined || typeof entry !== "object" || entry === null) {
      continue;
    }

    if (typeof entry.lts !== "string" || typeof entry.end !== "string") {
      continue;
    }

    const major = Number(match.groups.major);

    if (entry.lts <= today && today < entry.end) {
      const isActive = typeof entry.maintenance !== "string" || today < entry.maintenance;
      lines.push({
        end: entry.end,
        lts: entry.lts,
        major,
        status: isActive ? "active" : "maintenance",
        codename: typeof entry.codename === "string" ? entry.codename : "",
        maintenance: typeof entry.maintenance === "string" ? entry.maintenance : null,
      });
    }
  }

  return lines.toSorted((left, right) => left.major - right.major);
}

function findNextFutureLtsMajor(schedule, highestSupportedMajor) {
  const scheduledNext = [];

  for (const [key, entry] of Object.entries(schedule)) {
    const match = /^v(?<major>\d+)$/u.exec(key);

    if (match?.groups === undefined || typeof entry !== "object" || entry === null) {
      continue;
    }

    if (typeof entry.lts !== "string") {
      continue;
    }

    const major = Number(match.groups.major);

    if (major > highestSupportedMajor) {
      scheduledNext.push(major);
    }
  }

  if (scheduledNext.length > 0) {
    return Math.min(...scheduledNext);
  }

  // Node.js 27 以降は年 1 回のメジャーリリースがすべて LTS 対象になるため +1 とする
  return highestSupportedMajor + 1;
}

function normalizeDistVersion(versionText) {
  if (typeof versionText !== "string") {
    return null;
  }

  const normalized = versionText.startsWith("v") ? versionText.slice(1) : versionText;
  const parsed = parseSemver(normalized);

  if (parsed === null) {
    return null;
  }

  return {
    version: normalized,
    ...parsed,
  };
}

function findLatestReleasesByMajor(distIndex, major, today, cooldownDays = DEFAULT_COOLDOWN_DAYS) {
  let latest = null;
  let latestSecurity = null;
  let latestEligible = null;

  for (const entry of distIndex) {
    if (typeof entry !== "object" || entry === null) {
      continue;
    }

    const parsed = normalizeDistVersion(entry.version);

    if (parsed === null || parsed.major !== major) {
      continue;
    }

    const release = {
      date: typeof entry.date === "string" ? entry.date : "",
      parsed,
      version: parsed.version,
      security: entry.security === true,
    };

    if (latest === null || compareSemver(release.parsed, latest.parsed) > 0) {
      latest = release;
    }

    if (
      release.security &&
      (latestSecurity === null || compareSemver(release.parsed, latestSecurity.parsed) > 0)
    ) {
      latestSecurity = release;
    }

    const ageDays = diffDaysUtc(release.date, today);
    const eligible = release.security || (ageDays !== null && ageDays >= cooldownDays);

    if (
      eligible &&
      (latestEligible === null || compareSemver(release.parsed, latestEligible.parsed) > 0)
    ) {
      latestEligible = release;
    }
  }

  return {
    latest,
    latestEligible: latestEligible ?? latestSecurity ?? latest,
    latestSecurity,
  };
}

function readMiseNodeSpec(content) {
  const match = /^(\s*node\s*=\s*")(?<spec>\d+(?:\.\d+\.\d+)?)(".*)$/mu.exec(content);

  if (match?.groups?.spec === undefined) {
    throw new Error(".config/mise.toml に node のバージョン定義が見つかりません。");
  }

  const spec = match.groups.spec;
  const exact = parseSemver(spec);

  return {
    spec,
    exact,
    major: exact !== null ? exact.major : Number(spec),
  };
}

function updateMiseNodeVersion(content, version) {
  const pattern = /^(\s*node\s*=\s*")\d+(?:\.\d+\.\d+)?(".*)$/mu;

  if (!pattern.test(content)) {
    throw new Error(".config/mise.toml に node のバージョン定義が見つかりません。");
  }

  return content.replace(pattern, `$1${version}$2`);
}

function updateReadmeNodeSummary(content, summary) {
  const pattern = /^Node\.js は .+が必要です（.+）。$/mu;

  if (!pattern.test(content)) {
    return {
      found: false,
      content,
    };
  }

  return {
    found: true,
    content: content.replace(pattern, summary),
  };
}

function computeNodePolicy({
  today,
  schedule,
  distIndex,
  upgradeLts = false,
  cooldownDays = DEFAULT_COOLDOWN_DAYS,
  eolWarningDays = DEFAULT_EOL_WARNING_DAYS,
  currentMiseSpec,
}) {
  const supportedLines = selectSupportedLtsLines(schedule, today);

  if (supportedLines.length === 0) {
    throw new Error("サポート中の Node.js LTS ラインを取得できませんでした。");
  }

  const activeLts =
    supportedLines.findLast((line) => line.status === "active") ?? supportedLines.at(-1);
  const currentExact = parseSemver(currentMiseSpec);
  const currentMajor = currentExact !== null ? currentExact.major : Number(currentMiseSpec);
  const currentLine = supportedLines.find((line) => line.major === currentMajor) ?? null;
  const daysUntilEol = currentLine === null ? -1 : diffDaysUtc(today, currentLine.end);
  const needsMajorUpgrade =
    upgradeLts || currentLine === null || (daysUntilEol !== null && daysUntilEol <= eolWarningDays);
  const targetMajor = needsMajorUpgrade ? activeLts.major : currentMajor;

  const ltsDetails = supportedLines.map((line) => {
    const releases = findLatestReleasesByMajor(distIndex, line.major, today, cooldownDays);
    const minVersion = releases.latestSecurity?.version ?? `${line.major}.0.0`;

    return {
      ...line,
      minVersion,
      latestVersion: releases.latest?.version ?? minVersion,
      latestEligible: releases.latestEligible,
      latestSecurity: releases.latestSecurity,
    };
  });

  const targetDetail = ltsDetails.find((line) => line.major === targetMajor);

  if (targetDetail === undefined || targetDetail.latestEligible === null) {
    throw new Error(`Node.js ${targetMajor} 系のリリース情報が見つかりません。`);
  }

  const nextFutureMajor = findNextFutureLtsMajor(schedule, supportedLines.at(-1).major);
  const rootEnginesNode = [
    ...ltsDetails.map((line) => `^${line.minVersion}`),
    `>=${nextFutureMajor}.0.0`,
  ].join(" || ");
  const packageEnginesNode = `>=${supportedLines[0].major}.0.0`;
  const targetMiseVersion = targetDetail.latestEligible.version;

  return {
    activeLts,
    ltsDetails,
    currentLine,
    targetMajor,
    currentExact,
    currentMajor,
    daysUntilEol,
    readmeSummary: formatSupportedNodeSummary(rootEnginesNode, targetMajor),
    eolWarningDays,
    currentMiseSpec,
    rootEnginesNode,
    needsMajorUpgrade,
    targetMiseVersion,
    packageEnginesNode,
  };
}

function evaluateCompliance({ policy, rootEnginesNode, packageEnginesMap }) {
  const errors = [];
  const notices = [];

  if (policy.currentLine === null) {
    errors.push(
      `.config/mise.toml の Node.js ${policy.currentMajor} 系はサポート終了（EOL）です。${policy.targetMiseVersion} への更新が必要です。`,
    );
  } else if (policy.daysUntilEol !== null && policy.daysUntilEol <= policy.eolWarningDays) {
    errors.push(
      `.config/mise.toml の Node.js ${policy.currentMajor} 系は ${policy.currentLine.end} に EOL を迎えます（残り ${policy.daysUntilEol} 日）。Active LTS（${policy.activeLts.major} 系）への移行が必要です。`,
    );
  } else {
    const currentDetail = policy.ltsDetails.find((line) => line.major === policy.currentMajor);

    if (
      policy.currentExact !== null &&
      currentDetail?.latestSecurity !== null &&
      currentDetail?.latestSecurity !== undefined &&
      compareSemver(policy.currentExact, currentDetail.latestSecurity.parsed) < 0
    ) {
      errors.push(
        `.config/mise.toml の Node.js ${policy.currentMiseSpec} にセキュリティーパッチ（${currentDetail.latestSecurity.version}、${currentDetail.latestSecurity.date}）が未適用です。`,
      );
    } else if (
      policy.currentExact !== null &&
      compareSemver(policy.currentExact, parseSemver(policy.targetMiseVersion)) < 0
    ) {
      notices.push(
        `Node.js ${policy.targetMiseVersion} が利用可能です（現在: ${policy.currentMiseSpec}）。`,
      );
    }

    if (
      policy.currentLine.status === "maintenance" &&
      policy.activeLts.major !== policy.currentMajor
    ) {
      notices.push(
        `Node.js ${policy.currentMajor} 系は Maintenance LTS（EOL: ${policy.currentLine.end}）です。Active LTS は ${policy.activeLts.major} 系です。`,
      );
    }
  }

  const rootClauses = parseNodeRange(rootEnginesNode);

  if (rootClauses.length === 0) {
    errors.push(`package.json の engines.node（${rootEnginesNode}）を解釈できません。`);
  } else {
    const supportedMajors = new Set(policy.ltsDetails.map((line) => line.major));

    for (const clause of rootClauses) {
      if (clause.op === "^" && !supportedMajors.has(clause.major)) {
        errors.push(
          `package.json の engines.node に EOL 済みの Node.js ${clause.major} 系が含まれています。`,
        );
      }
    }

    for (const detail of policy.ltsDetails) {
      const matched = rootClauses.find(
        (clause) => clause.op === "^" && clause.major === detail.major,
      );
      const requiredMin = parseSemver(detail.minVersion);

      if (matched === undefined) {
        const coveredByGte = rootClauses.some(
          (clause) => clause.op === ">=" && compareSemver(clause, requiredMin) <= 0,
        );

        if (!coveredByGte || detail.latestSecurity !== null) {
          errors.push(
            `package.json の engines.node に Node.js ${detail.major} 系のセキュリティー下限（^${detail.minVersion}）が指定されていません。`,
          );
        }
      } else if (compareSemver(matched, requiredMin) < 0) {
        errors.push(
          `package.json の engines.node の Node.js ${detail.major} 系下限（^${matched.version}）が最新セキュリティーパッチ（^${detail.minVersion}）より古いです。`,
        );
      }
    }
  }

  const minSupportedMajor = policy.ltsDetails[0].major;

  for (const [relativePath, range] of Object.entries(packageEnginesMap)) {
    const clauses = parseNodeRange(range);

    if (clauses.length === 0) {
      continue;
    }

    const lowestMajor = Math.min(...clauses.map((clause) => clause.major));

    if (lowestMajor < minSupportedMajor) {
      errors.push(
        `${relativePath} の engines.node（${range}）が EOL 済みの Node.js ${lowestMajor} 系を許容しています（>=${minSupportedMajor}.0.0 が必要です）。`,
      );
    }
  }

  return {
    errors,
    notices,
  };
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "user-agent": process.env.NODE_VERSION_USER_AGENT ?? "node-version-check",
      },
    });

    if (!response.ok) {
      throw new Error(`${url} の取得に失敗しました（HTTP ${response.status}）。`);
    }

    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function collectPackageJsonPaths(root) {
  const paths = [];

  for (const base of ["packages", join("scripts", "templates")]) {
    const dir = join(root, base);

    if (!existsSync(dir)) {
      continue;
    }

    for (const entry of readdirSync(dir, { withFileTypes: true }).toSorted((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (!entry.isDirectory()) {
        continue;
      }

      const pkgPath = join(dir, entry.name, "package.json");

      if (existsSync(pkgPath)) {
        paths.push({
          absolute: pkgPath,
          relative: `${base}/${entry.name}/package.json`.replaceAll("\\", "/"),
        });
      }
    }
  }

  return paths;
}

function updateJsonEnginesNode(content, nextEnginesNode) {
  const data = JSON.parse(content);
  const current = data?.engines?.node;

  if (current === nextEnginesNode) {
    return {
      changed: false,
      content,
    };
  }

  data.engines = {
    ...data.engines,
    node: nextEnginesNode,
  };

  return {
    changed: true,
    content: `${JSON.stringify(data, null, 2)}\n`,
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.help) {
    process.stdout.write(USAGE);

    return;
  }

  const [schedule, distIndex] = await Promise.all([
    fetchJson(SCHEDULE_URL),
    fetchJson(DIST_INDEX_URL),
  ]);

  const today = todayUtcIso();
  const misePath = join(ROOT, ".config", "mise.toml");
  const miseContent = readFileSync(misePath, "utf8");
  const { spec: currentMiseSpec } = readMiseNodeSpec(miseContent);

  const policy = computeNodePolicy({
    today,
    schedule,
    distIndex,
    upgradeLts: options.upgradeLts,
    cooldownDays: options.cooldownDays,
    eolWarningDays: options.eolWarningDays,
    currentMiseSpec,
  });

  const rootPkgPath = join(ROOT, "package.json");
  const rootPkgContent = readFileSync(rootPkgPath, "utf8");
  const rootPkg = JSON.parse(rootPkgContent);
  const packageFiles = collectPackageJsonPaths(ROOT);
  const packageEnginesMap = {};

  for (const file of packageFiles) {
    const pkg = JSON.parse(readFileSync(file.absolute, "utf8"));

    if (typeof pkg?.engines?.node === "string") {
      packageEnginesMap[file.relative] = pkg.engines.node;
    }
  }

  if (!options.fix) {
    const { errors, notices } = evaluateCompliance({
      policy,
      rootEnginesNode: rootPkg?.engines?.node ?? "",
      packageEnginesMap,
    });

    for (const notice of notices) {
      console.log(`情報: ${notice}`);
    }

    if (errors.length > 0) {
      for (const error of errors) {
        console.error(`エラー: ${error}`);
      }

      console.error(
        "修復するには `node scripts/update-node-version.mjs --fix` を実行してください。",
      );
      process.exitCode = 1;

      return;
    }

    const summary = policy.ltsDetails
      .map((line) => `v${line.major} (>=${line.minVersion}, EOL ${line.end})`)
      .join(", ");
    console.log(
      `Node.js のバージョン設定は EOL・セキュリティーパッチ基準を満たしています（${summary}）。`,
    );

    return;
  }

  let updatedFiles = 0;

  const nextMiseContent = updateMiseNodeVersion(miseContent, policy.targetMiseVersion);

  if (nextMiseContent !== miseContent) {
    writeFileSync(misePath, nextMiseContent, "utf8");
    console.log(`.config/mise.toml: node を ${policy.targetMiseVersion} に更新しました。`);
    updatedFiles += 1;
  }

  const rootPkgResult = updateJsonEnginesNode(rootPkgContent, policy.rootEnginesNode);

  if (rootPkgResult.changed) {
    writeFileSync(rootPkgPath, rootPkgResult.content, "utf8");
    console.log(`package.json: engines.node を "${policy.rootEnginesNode}" に更新しました。`);
    updatedFiles += 1;
  }

  for (const file of packageFiles) {
    const raw = readFileSync(file.absolute, "utf8");
    const pkg = JSON.parse(raw);

    if (typeof pkg?.engines?.node !== "string") {
      continue;
    }

    const result = updateJsonEnginesNode(raw, policy.packageEnginesNode);

    if (result.changed) {
      writeFileSync(file.absolute, result.content, "utf8");
      console.log(
        `${file.relative}: engines.node を "${policy.packageEnginesNode}" に更新しました。`,
      );
      updatedFiles += 1;
    }
  }

  const readmePath = join(ROOT, "README.md");

  if (existsSync(readmePath)) {
    const readmeContent = readFileSync(readmePath, "utf8");
    const readmeResult = updateReadmeNodeSummary(readmeContent, policy.readmeSummary);

    if (readmeResult.found && readmeResult.content !== readmeContent) {
      writeFileSync(readmePath, readmeResult.content, "utf8");
      console.log("README.md: Node.js の必要バージョン記載を更新しました。");
      updatedFiles += 1;
    }
  }

  if (updatedFiles === 0) {
    console.log(`Node.js のバージョン設定は最新です（mise: ${policy.targetMiseVersion}）。`);
  }
}

if (isMainModule(import.meta.filename)) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

export {
  parseArgs,
  diffDaysUtc,
  readMiseNodeSpec,
  computeNodePolicy,
  evaluateCompliance,
  updateJsonEnginesNode,
  updateMiseNodeVersion,
  findNextFutureLtsMajor,
  selectSupportedLtsLines,
  updateReadmeNodeSummary,
  findLatestReleasesByMajor,
};
