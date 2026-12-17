import { statSync, existsSync, readFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";

import type { UserConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

type TestConfig = NonNullable<UserConfig["test"]>;
type PackConfig = Exclude<NonNullable<UserConfig["pack"]>, readonly unknown[]>;

const COVERAGE_REPORTERS = ["text", "json-summary", "html"] as const;

const COVERAGE_THRESHOLDS = {
  lines: 85,
  branches: 85,
  functions: 85,
  statements: 85,
} as const;

interface RawTsconfig {
  readonly compilerOptions?: unknown;
  readonly extends?: unknown;
}

interface RawCompilerOptions {
  readonly target?: unknown;
}

function isJsonObject(value: unknown): value is RawTsconfig {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRawCompilerOptions(value: unknown): value is RawCompilerOptions {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readTsconfig(filePath: string): RawTsconfig {
  const content = readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch (error) {
    throw new Error(`tsconfig "${filePath}" の解析に失敗しました。`, { cause: error });
  }

  if (!isJsonObject(json)) {
    throw new Error(`tsconfig "${filePath}" が不正です。JSON オブジェクトを指定してください。`);
  }

  return json;
}

function readExtendsList(filePath: string, content: RawTsconfig): string[] {
  const extendsValue = content.extends;
  if (extendsValue === undefined) {
    return [];
  }
  if (typeof extendsValue === "string") {
    return [extendsValue];
  }
  if (
    Array.isArray(extendsValue) &&
    extendsValue.every((entry): entry is string => typeof entry === "string")
  ) {
    return [...extendsValue];
  }

  throw new Error(
    `tsconfig "${filePath}" の "extends" が不正です。文字列または文字列の配列を指定してください。`,
  );
}

function readOwnTarget(filePath: string, content: RawTsconfig): string | undefined {
  const compilerOptions = content.compilerOptions;
  if (compilerOptions === undefined) {
    return undefined;
  }
  if (!isRawCompilerOptions(compilerOptions)) {
    throw new Error(`tsconfig "${filePath}" の "compilerOptions" が不正です。`);
  }

  const target = compilerOptions.target;
  if (target === undefined) {
    return undefined;
  }
  if (typeof target !== "string") {
    throw new Error(`tsconfig "${filePath}" の "compilerOptions.target" が不正です。`);
  }

  return target;
}

function resolveRelativeTsconfig(fromFile: string, specifier: string): string {
  const base = resolve(dirname(fromFile), specifier);
  const candidates = [base, `${base}.json`, join(base, "tsconfig.json")];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate;
    }
  }

  throw new Error(`"${fromFile}" が継承する tsconfig "${specifier}" を解決できません。`);
}

function resolveTargetFromFile(filePath: string, chain: readonly string[]): string | undefined {
  if (chain.includes(filePath)) {
    throw new Error(`tsconfig の extends に循環があります: ${[...chain, filePath].join(" -> ")}`);
  }

  const content = readTsconfig(filePath);
  const ownTarget = readOwnTarget(filePath, content);
  if (ownTarget !== undefined) {
    return ownTarget;
  }

  const extendsList = readExtendsList(filePath, content);
  const nextChain = [...chain, filePath];
  for (let index = extendsList.length - 1; index >= 0; index -= 1) {
    const specifier = extendsList[index];
    if (specifier === undefined || (!specifier.startsWith("./") && !specifier.startsWith("../"))) {
      continue;
    }
    const extendedPath = resolveRelativeTsconfig(filePath, specifier);
    const target = resolveTargetFromFile(extendedPath, nextChain);
    if (target !== undefined) {
      return target;
    }
  }

  return undefined;
}

function resolveTsconfigTarget(configDir: string): string {
  const startPath = resolve(configDir, "tsconfig.base.json");
  if (!existsSync(startPath)) {
    throw new Error(`tsconfig "${startPath}" が見つかりません。`);
  }

  const target = resolveTargetFromFile(startPath, []);
  if (target === undefined) {
    throw new Error(`tsconfig "${startPath}" から "compilerOptions.target" を解決できません。`);
  }

  return target;
}

function coverageBase(provider: "istanbul" | "v8"): NonNullable<TestConfig["coverage"]> {
  return {
    provider,
    reporter: [...COVERAGE_REPORTERS],
    thresholds: { ...COVERAGE_THRESHOLDS },
  };
}

export function browserTestConfig(configDir: string): UserConfig {
  const target = resolveTsconfigTarget(configDir);
  const test: TestConfig = {
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }, { browser: "firefox" }, { browser: "webkit" }],
    },
    coverage: coverageBase("istanbul"),
  };

  return {
    oxc: { target },
    test,
  };
}

export function nodeTestConfig(configDir: string): UserConfig {
  const target = resolveTsconfigTarget(configDir);
  const test: TestConfig = {
    coverage: coverageBase("v8"),
  };

  return {
    oxc: { target },
    test,
  };
}

export function packConfig(configDir: string): UserConfig {
  const target = resolveTsconfigTarget(configDir);
  const pack: PackConfig = {
    dts: {
      generator: "oxc",
      sourcemap: true,
    },
    entry: ["../src/index.ts"],
    format: ["esm"],
    outDir: "../dist",
    target,
    tsconfig: "tsconfig.pack.json",
    sourcemap: true,
    fixedExtension: false,
  };

  return {
    oxc: { target },
    pack,
  };
}
