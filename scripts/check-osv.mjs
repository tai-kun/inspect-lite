#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

import { isMainModule } from "./lib/main-module.mjs";

const ROOT = resolve(import.meta.dirname, "..");

const SEVERITY_ORDER = {
  low: 1,
  high: 3,
  medium: 2,
  unknown: 0,
  critical: 4,
};

function printHelp() {
  console.log(`使い方: node scripts/check-osv.mjs [--min-severity=<low|medium|high|critical>]

osv-scanner で pnpm-lock.yaml をスキャンし、指定した重大度以上の脆弱性があれば失敗します。
既定の重大度は critical です（pnpm audit --audit-level critical と揃えています）。`);
}

function parseArgs(args) {
  let minSeverity = "critical";

  for (const arg of args) {
    if (arg === "-h" || arg === "--help") {
      return {
        help: true,
        minSeverity,
      };
    }

    if (arg.startsWith("--min-severity=")) {
      const value = arg.slice("--min-severity=".length).toLowerCase();

      if (!(value in SEVERITY_ORDER) || value === "unknown") {
        throw new Error(
          `--min-severity の値が不正です: ${JSON.stringify(value)}（low / medium / high / critical のいずれかを指定してください）。`,
        );
      }

      minSeverity = value;
      continue;
    }

    throw new Error(`不明な引数です: ${arg}`);
  }

  return {
    help: false,
    minSeverity,
  };
}

function severityFromScore(rawScore) {
  const score = Number(rawScore);

  if (!Number.isFinite(score) || score <= 0) {
    return "unknown";
  }

  if (score >= 9) {
    return "critical";
  }

  if (score >= 7) {
    return "high";
  }

  if (score >= 4) {
    return "medium";
  }

  return "low";
}

function severityFromLabel(rawLabel) {
  if (typeof rawLabel !== "string") {
    return "unknown";
  }

  const normalized = rawLabel.trim().toLowerCase();

  if (normalized === "moderate") {
    return "medium";
  }

  return normalized in SEVERITY_ORDER ? normalized : "unknown";
}

function maxSeverity(a, b) {
  return (SEVERITY_ORDER[a] ?? 0) >= (SEVERITY_ORDER[b] ?? 0) ? a : b;
}

function extractFindings(report) {
  const findings = [];
  const results = Array.isArray(report?.results) ? report.results : [];

  for (const result of results) {
    const packages = Array.isArray(result?.packages) ? result.packages : [];

    for (const pkgEntry of packages) {
      const pkgName = pkgEntry?.package?.name ?? "unknown";
      const pkgVersion = pkgEntry?.package?.version ?? "unknown";
      const vulns = Array.isArray(pkgEntry?.vulnerabilities) ? pkgEntry.vulnerabilities : [];
      const vulnById = new Map(vulns.map((vuln) => [vuln?.id, vuln]));
      const groups = Array.isArray(pkgEntry?.groups) ? pkgEntry.groups : [];

      for (const group of groups) {
        const ids = Array.isArray(group?.ids) ? group.ids : [];
        let severity = severityFromScore(group?.max_severity);

        for (const id of ids) {
          const vuln = vulnById.get(id);
          severity = maxSeverity(severity, severityFromLabel(vuln?.database_specific?.severity));
        }

        findings.push({
          ids,
          name: pkgName,
          version: pkgVersion,
          maxScore: group?.max_severity ?? "",
          severity,
        });
      }
    }
  }

  return findings;
}

function filterViolations(findings, minSeverity = "critical") {
  const threshold = SEVERITY_ORDER[minSeverity] ?? SEVERITY_ORDER.critical;

  return findings.filter((finding) => (SEVERITY_ORDER[finding.severity] ?? 0) >= threshold);
}

function countBySeverity(findings) {
  const counts = {
    low: 0,
    high: 0,
    medium: 0,
    unknown: 0,
    critical: 0,
  };

  for (const finding of findings) {
    counts[finding.severity] = (counts[finding.severity] ?? 0) + 1;
  }

  return counts;
}

function runOsvScanner(cwd = ROOT) {
  const result = spawnSync(
    "osv-scanner",
    ["scan", "source", "--format", "json", "--lockfile", "pnpm-lock.yaml"],
    {
      cwd,
      encoding: "utf8",
      maxBuffer: 20 * 1024 * 1024,
    },
  );

  if (result.error !== undefined) {
    throw new Error(`osv-scanner を起動できませんでした: ${result.error.message}`);
  }

  if (result.status !== 0 && result.status !== 1) {
    const detail = (result.stderr ?? "").trim();
    throw new Error(
      `osv-scanner が異常終了しました（終了コード: ${result.status ?? "不明"}）。${detail === "" ? "" : `\n${detail}`}`,
    );
  }

  try {
    return JSON.parse(result.stdout);
  } catch (error) {
    throw new Error(
      `osv-scanner の JSON 出力を解釈できませんでした: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

function main() {
  const { help, minSeverity } = parseArgs(process.argv.slice(2));

  if (help) {
    printHelp();

    return;
  }

  const report = runOsvScanner();
  const findings = extractFindings(report);
  const counts = countBySeverity(findings);
  const violations = filterViolations(findings, minSeverity);

  console.log(
    `OSV スキャン結果: critical=${counts.critical}, high=${counts.high}, medium=${counts.medium}, low=${counts.low}, unknown=${counts.unknown}`,
  );

  if (violations.length > 0) {
    console.error(`重大度 ${minSeverity} 以上の脆弱性が ${violations.length} 件検出されました:`);

    for (const item of violations) {
      console.error(
        `  - [${item.severity}] ${item.name}@${item.version}: ${item.ids.join(", ")} (CVSS: ${item.maxScore || "N/A"})`,
      );
    }

    process.exitCode = 1;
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

export {
  parseArgs,
  countBySeverity,
  extractFindings,
  filterViolations,
  severityFromLabel,
  severityFromScore,
};
