#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { issueNotice, appendOutputs } from "../lib/github-actions.mjs";
import { isMainModule } from "../lib/main-module.mjs";
import { formatCommand, runCommandOrThrow } from "../lib/run-command.mjs";

const ROOT = resolve(import.meta.dirname, "../..");
const ISSUE_TITLE = "依存関係の更新";
const PATCH_NAME = "update.patch";
const CATEGORIES = [
  {
    title: "依存関係",
    matches: (path) =>
      path === "package.json" ||
      path === "pnpm-workspace.yaml" ||
      path === "pnpm-lock.yaml" ||
      path.endsWith("/package.json"),
  },
  {
    title: "mise",
    matches: (path) => path === ".config/mise.toml" || path.endsWith("/.config/mise.toml"),
  },
  {
    title: "エージェントスキル",
    matches: (path) => path === "skills-lock.json",
  },
  {
    title: "GitHub Actions",
    matches: (path) => path.startsWith(".github/workflows/"),
  },
];

function parseChangedFiles(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

function categorizeFiles(files) {
  const groups = [];

  for (const category of CATEGORIES) {
    const matched = files.filter((file) => category.matches(file));

    if (matched.length > 0) {
      groups.push({
        files: matched,
        title: category.title,
      });
    }
  }

  const rest = files.filter((file) => !CATEGORIES.some((category) => category.matches(file)));

  if (rest.length > 0) {
    groups.push({
      files: rest,
      title: "その他",
    });
  }

  return groups;
}

function buildIssueBody(options) {
  const lines = ["`mise update` による自動更新です。", "", `変更: ${options.shortstat}`];

  if (options.runUrl !== null) {
    lines.push(`実行: ${options.runUrl}`);
  }

  lines.push(
    "",
    "この Issue はワークフローが毎回更新します。取り込むには、ローカルで `mise update` を実行して差分を確認してください。",
  );

  for (const group of categorizeFiles(options.files)) {
    lines.push("", `### ${group.title}`, "");

    for (const file of group.files) {
      lines.push(`- \`${file}\``);
    }
  }

  if (options.artifactName !== null) {
    lines.push(
      "",
      `完全な差分は実行結果の \`${options.artifactName}\` アーティファクトに含まれます。`,
    );
  }

  return `${lines.join("\n")}\n`;
}

function parseIssueList(text) {
  const value = text.trim();

  if (value === "") {
    return [];
  }

  let parsed;

  try {
    parsed = JSON.parse(value);
  } catch (error) {
    throw new Error(
      `Issue の一覧を解釈できませんでした: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  if (!Array.isArray(parsed)) {
    throw new Error("Issue の一覧が配列ではありません。");
  }

  return parsed
    .filter(
      (issue) =>
        typeof issue === "object" &&
        issue !== null &&
        Number.isInteger(issue.number) &&
        typeof issue.title === "string",
    )
    .map((issue) => ({
      title: issue.title,
      number: issue.number,
    }));
}

function findIssueNumber(issues, title) {
  const found = issues.find((issue) => issue.title === title);

  return found === undefined ? null : found.number;
}

function runCommand(command, args) {
  runCommandOrThrow(command, args, {
    cwd: ROOT,
    stdio: "inherit",
  });
}

function readCommand(command, args) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "utf8",
  });

  if (result.error !== undefined) {
    throw new Error(
      `${formatCommand(command, args)} を起動できませんでした。${result.error.message}`,
    );
  }

  if (result.status !== 0) {
    throw new Error(
      `${formatCommand(command, args)} が失敗しました（終了コード: ${result.status ?? "不明"}）。${(result.stderr ?? "").trim()}`,
    );
  }

  return (result.stdout ?? "").trim();
}

function currentRunUrl() {
  const server = process.env.GITHUB_SERVER_URL ?? "https://github.com";
  const repository = process.env.GITHUB_REPOSITORY ?? "";
  const runId = process.env.GITHUB_RUN_ID ?? "";

  if (repository === "" || runId === "") {
    return null;
  }

  return `${server}/${repository}/actions/runs/${runId}`;
}

function writePatch(path) {
  // 未追跡ファイルも差分に含めるため、一時的にステージします。
  // CI の作業ツリーは破棄されるため、コミットは行いません。
  runCommand("git", ["add", "-A"]);
  writeFileSync(path, readCommand("git", ["diff", "--cached"]), "utf8");
}

function parseIssueUrl(text) {
  const url = text.trim().split("\n").at(-1) ?? "";
  const number = Number(/\/issues\/(?<number>\d+)$/u.exec(url)?.groups?.number);

  if (!Number.isInteger(number) || number <= 0) {
    throw new Error(`Issue の URL を解釈できませんでした: ${url}`);
  }

  return {
    url,
    number,
  };
}

function createOrUpdateIssue(bodyPath) {
  const issues = parseIssueList(
    readCommand("gh", [
      "issue",
      "list",
      "--state",
      "open",
      "--limit",
      "100",
      "--json",
      "number,title",
    ]),
  );
  const existing = findIssueNumber(issues, ISSUE_TITLE);

  if (existing !== null) {
    runCommand("gh", ["issue", "edit", String(existing), "--body-file", bodyPath]);
    issueNotice(`Issue #${existing} を更新しました。`);

    return {
      url: readCommand("gh", ["issue", "view", String(existing), "--json", "url", "--jq", ".url"]),
      number: existing,
    };
  }

  const created = parseIssueUrl(
    readCommand("gh", ["issue", "create", "--title", ISSUE_TITLE, "--body-file", bodyPath]),
  );
  issueNotice("Issue を作成しました。");

  return created;
}

function main() {
  const dryRun = process.env.DRY_RUN === "true";
  const status = readCommand("git", ["status", "--porcelain"]);

  if (status === "") {
    issueNotice("更新はありませんでした。");
    appendOutputs({ changed: "false" });

    return;
  }

  if (dryRun) {
    console.log(status);
    issueNotice("ドライランのため、Issue の作成は行いません。");
    appendOutputs({ changed: "true" });

    return;
  }

  const patchPath = join(process.env.RUNNER_TEMP ?? tmpdir(), PATCH_NAME);
  writePatch(patchPath);

  const files = parseChangedFiles(readCommand("git", ["diff", "--cached", "--name-only"]));
  const shortstat = readCommand("git", ["diff", "--cached", "--shortstat"]);
  const bodyPath = join(process.env.RUNNER_TEMP ?? tmpdir(), "update-issue-body.md");

  writeFileSync(
    bodyPath,
    buildIssueBody({
      files,
      runUrl: currentRunUrl(),
      shortstat,
      artifactName: PATCH_NAME,
    }),
    "utf8",
  );

  const issue = createOrUpdateIssue(bodyPath);

  appendOutputs({
    url: issue.url,
    number: String(issue.number),
    changed: "true",
    artifact: PATCH_NAME,
  });
  console.log(`Issue: ${issue.url}`);
}

if (isMainModule(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

export {
  PATCH_NAME,
  ISSUE_TITLE,
  parseIssueUrl,
  buildIssueBody,
  parseIssueList,
  categorizeFiles,
  findIssueNumber,
  parseChangedFiles,
};
