#!/usr/bin/env node

import { appendSummary } from "../lib/github-actions.mjs";
import { isMainModule } from "../lib/main-module.mjs";
import { parseReleaseList } from "../lib/release-list.mjs";

function releaseUrl(repository, tag) {
  return `https://github.com/${repository}/releases/tag/${tag}`;
}

function npmPackageUrl(name, version) {
  return `https://www.npmjs.com/package/${name}/v/${version}`;
}

function formatReleaseEntry(entry, options) {
  const tag = `${entry.name}@${entry.version}`;
  const lines = [`- ${tag}`, `  - npm: ${npmPackageUrl(entry.name, entry.version)}`];

  if (Number(options.releaseCount) <= 1) {
    lines.push(`  - release: ${releaseUrl(options.repository, tag)}`);
  }

  return lines;
}

function formatAggregatedRelease(options) {
  return `Release: ${releaseUrl(options.repository, options.releaseTag)} （${options.releaseCount} 件分を 1 つに集約）`;
}

function buildResultSummary(options) {
  const lines = ["## リリース結果", ""];

  if (Number(options.releaseCount) > 1) {
    lines.push(formatAggregatedRelease(options), "");
  }

  for (const entry of parseReleaseList(options.listText)) {
    lines.push(...formatReleaseEntry(entry, options));
  }

  return `${lines.join("\n")}\n`;
}

function buildDryRunSummary(options) {
  const count = Number(options.releaseCount);
  const aggregated = count > 1;
  const entries = parseReleaseList(options.listText);
  const lines = [
    "## ドライラン結果（公開は行いません）",
    "",
    "### 公開対象",
    "",
    "| ディレクトリ | パッケージ | バージョン |",
    "| --- | --- | --- |",
    ...entries.map((entry) => `| ${entry.dir} | ${entry.name} | ${entry.version} |`),
    "",
    "### コミットメッセージ",
    "",
    "```",
    options.message,
    "```",
    "",
    "### 作成するタグ",
    "",
    ...entries.map((entry) => `- ${entry.name}@${entry.version}`),
  ];

  if (aggregated) {
    lines.push(`- ${options.releaseTag} （集約用）`);
  }

  lines.push(
    "",
    aggregated
      ? `Release は ${options.releaseTag} に 1 つ集約します（タイトル: v${options.releaseVersion}）。`
      : `Release は ${options.releaseTag} に作成します。`,
    "",
    "### CHANGELOG 追記内容",
    "",
    options.changelog,
    "",
    "### デバッグ情報",
    "",
    `- first_tag: ${options.firstTag}`,
    `- release_tag: ${options.releaseTag}`,
    `- release_title: ${aggregated ? `v${options.releaseVersion}` : options.releaseTag}`,
    `- version: ${options.releaseVersion}`,
    `- count: ${options.releaseCount}`,
    `- non_private: ${options.nonPrivate}`,
  );

  return `${lines.join("\n")}\n`;
}

function main() {
  const mode = process.argv[2];

  if (mode !== "result" && mode !== "dry-run") {
    throw new Error('第一引数には "result" または "dry-run" を指定してください。');
  }

  const repository = process.env.GITHUB_REPOSITORY;

  if (repository === undefined || repository === "") {
    throw new Error("GITHUB_REPOSITORY が設定されていません。");
  }

  const listText = process.env.LIST;

  if (listText === undefined) {
    throw new Error("LIST が設定されていません。");
  }

  if (mode === "result") {
    const releaseCountRaw = process.env.RELEASE_COUNT ?? "";
    const releaseCount = releaseCountRaw === "" ? "1" : releaseCountRaw;
    const releaseTag = process.env.RELEASE_TAG ?? "";
    const summary = buildResultSummary({
      listText,
      releaseTag,
      repository,
      releaseCount,
    });
    appendSummary(summary);

    return;
  }

  const summary = buildDryRunSummary({
    message: process.env.MESSAGE ?? "",
    firstTag: process.env.FIRST_TAG ?? "",
    listText,
    changelog: process.env.CHANGELOG ?? "",
    nonPrivate: process.env.NON_PRIVATE ?? "",
    releaseTag: process.env.RELEASE_TAG ?? "",
    releaseCount: process.env.RELEASE_COUNT ?? "",
    releaseVersion: process.env.RELEASE_VERSION ?? "",
  });
  appendSummary(summary);

  console.log("::notice::ドライランのため、コミット・タグ・Release・npm 公開は行いませんでした。");
}

if (isMainModule(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

export { parseReleaseList, buildDryRunSummary, buildResultSummary };
