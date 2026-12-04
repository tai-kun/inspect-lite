import { spawnSync } from "node:child_process";

function parseFixFlag(argv) {
  let fix = false;

  for (const arg of argv) {
    if (arg === "--fix") {
      fix = true;
      continue;
    }

    throw new Error(`不明な引数です: ${arg}`);
  }

  return { fix };
}

function formatCommand(command, args) {
  return [command, ...args].join(" ");
}

function runCommandOrThrow(command, args, options = {}) {
  const result = spawnSync(command, args, options);

  if (result.error !== undefined) {
    throw new Error(
      `${formatCommand(command, args)} を起動できませんでした。${result.error.message}`,
      { cause: result.error },
    );
  }

  if (result.status !== 0) {
    throw new Error(
      `${formatCommand(command, args)} が失敗しました（終了コード: ${result.status ?? "不明"}）。`,
    );
  }

  return result;
}

function readCommandOutput(command, args, options = {}) {
  const result = runCommandOrThrow(command, args, {
    ...options,
    encoding: "utf8",
  });

  return (result.stdout ?? "").trim();
}

export { parseFixFlag, formatCommand, readCommandOutput, runCommandOrThrow };
