import { appendFileSync } from "node:fs";

function startGroup(name) {
  console.log(`::group::${name}`);
}

function endGroup() {
  console.log("::endgroup::");
}

function issueNotice(message) {
  console.log(`::notice::${message}`);
}

function outputFilePath(name) {
  const path = process.env[name];

  if (path === undefined || path === "") {
    throw new Error(`${name} が設定されていません。GitHub Actions の実行環境で使ってください。`);
  }

  return path;
}

function createDelimiter(value) {
  let delimiter = "EOF";

  while (value.includes(delimiter)) {
    delimiter = `_${delimiter}`;
  }

  return delimiter;
}

function formatOutput(name, value) {
  if (value.includes("\n") || value.includes("\r")) {
    const delimiter = createDelimiter(value);

    return `${name}<<${delimiter}\n${value}\n${delimiter}\n`;
  }

  return `${name}=${value}\n`;
}

function appendOutput(name, value) {
  appendFileSync(outputFilePath("GITHUB_OUTPUT"), formatOutput(name, value), "utf8");
}

function appendOutputs(record) {
  for (const [name, value] of Object.entries(record)) {
    appendOutput(name, value);
  }
}

function appendSummary(markdown) {
  const body = markdown.endsWith("\n") ? markdown : `${markdown}\n`;
  appendFileSync(outputFilePath("GITHUB_STEP_SUMMARY"), body, "utf8");
}

export { endGroup, startGroup, issueNotice, appendOutput, appendOutputs, appendSummary };
