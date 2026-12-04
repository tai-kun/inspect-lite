function requiredEnv(name) {
  const value = process.env[name];

  if (value === undefined || value === "") {
    throw new Error(`環境変数 ${name} が設定されていません。`);
  }

  return value;
}

function releaseCount() {
  const raw = process.env.RELEASE_COUNT ?? "";

  if (raw === "") {
    return 1;
  }

  const count = Number(raw);

  return Number.isNaN(count) ? 1 : count;
}

export { requiredEnv, releaseCount };
