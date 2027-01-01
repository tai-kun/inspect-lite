import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import cloudflare from "@cloudflare/oxlint-config";
import type { UserConfig, TestProjectConfiguration } from "vite-plus";
import { defineConfig } from "vite-plus";

import { ROOT } from "../scripts/lib/project-paths.mjs";

const TEST_CONFIG_FILES = {
  node: "vite.node.config.ts",
  browser: "vite.browser.config.ts",
};

const NO_CHECK_PATHS = [
  "**/.history/**",
  "**/.mutator/**",
  "**/coverage/**",
  "**/dist/**",
  "**/*.md",
  "**/*.mdx",
  "scripts/templates/**",
  "skills/**",
  "website/.blume/**",
];

type Config = Required<UserConfig>;
type OxfmtConfig = Required<Config["fmt"]>;

export default defineConfig({
  fmt: {
    sortImports: {
      order: "asc",
      groups: [
        "builtin",
        "external",
        ["internal", "subpath"],
        ["parent", "sibling", "index"],
        "style",
        "unknown",
      ],
      ignoreCase: true,
      internalPattern: ["~/", "@/", "#"],
      newlinesBetween: true,
      // 副作用のある import の順序は実行結果に影響するため、並べ替えません。
      sortSideEffects: false,
      partitionByComment: false,
      partitionByNewline: false,
    },
    sortTailwindcss: true,

    semi: true,
    astro: false,
    // 日本語の JSDoc は意図した行折り返しを保つため、JSDoc の再整形は無効にします。
    jsdoc: false,
    svelte: false,
    useTabs: false,
    tabWidth: 2,
    endOfLine: "lf",
    overrides: [],
    // 既定値も明示し、Oxfmt の既定値変更によって出力が揺れないようにします。
    // 日本語の Markdown は改行位置が表示に影響するため、そのまま保持します。
    proseWrap: "preserve",
    // 2 プロパティー以上のオブジェクトは Oxlint の tai-kun/object-properties-newline で複数行にし、その改行を保持します。
    objectWrap: "preserve",
    printWidth: 100,
    quoteProps: "as-needed",
    arrowParens: "always",
    singleQuote: false,
    associations: [],
    trailingComma: "all",
    bracketSpacing: true,
    ignorePatterns: NO_CHECK_PATHS,
    jsxSingleQuote: false,
    bracketSameLine: false,
    sortPackageJson: true,
    insertFinalNewline: true,
    singleAttributePerLine: false,
    vueIndentScriptAndStyle: false,
    htmlWhitespaceSensitivity: "css",
    embeddedLanguageFormatting: "auto",
    experimentalOperatorPosition: "end",
  } satisfies OxfmtConfig,
  lint: {
    extends: [cloudflare],

    env: {
      node: true,
      browser: true,
      builtin: true,
    },
    rules: {
      "typescript/array-type": [
        "error",
        {
          default: "array",
          readonly: "array",
        },
      ],
      "tai-kun/sort-jsx-props": "error",
      "tai-kun/member-ordering": "error",
      "tai-kun/sort-type-members": "error",
      "tai-kun/sort-object-properties": "error",
      "tai-kun/object-properties-newline": "error",
      "vite-plus/prefer-vite-plus-imports": "error",
      "tai-kun/overload-signatures-adjacent": "error",
      "tai-kun/sort-import-export-specifiers": "error",
    },
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: [
      {
        name: "vite-plus",
        specifier: "vite-plus/oxlint-plugin",
      },
      {
        name: "tai-kun",
        specifier: "@tai-kun/vp-lint-plugins",
      },
    ],
    overrides: [
      {
        files: ["**/*.{js,mjs}"],
        rules: {
          // JavaScript の戻り値には型注釈がないため、値あり・なしの return を許可します。
          "typescript/consistent-return": "off",
          // 型情報を持たない JavaScript スクリプトでは真偽値が any 扱いになるため、明示比較を強制しません。
          "typescript/strict-boolean-expressions": "off",
        },
      },
      {
        files: ["scripts/**/*.mjs"],
        rules: {
          // scripts は CLI として結果を標準出力・標準エラーへ出すため、console を許可します。
          "no-console": "off",
        },
      },
    ],
    ignorePatterns: NO_CHECK_PATHS,
  },
  test: {
    projects: [
      ...(function* listTestProjects() {
        function isPlainObject(value: unknown): value is object {
          return typeof value === "object" && value !== null && !Array.isArray(value);
        }

        function readJsonObject(...paths: readonly string[]): object | null {
          const path = join(ROOT, ...paths);
          const file = readFileSync(path, "utf8");
          const json: unknown = JSON.parse(file);

          return isPlainObject(json) ? json : null;
        }

        const rootPkg = readJsonObject("package.json");
        if (!rootPkg || !("workspaces" in rootPkg) || !Array.isArray(rootPkg.workspaces)) {
          return;
        }

        const configFiles = Object.entries(TEST_CONFIG_FILES);
        for (const dir of rootPkg.workspaces) {
          if (typeof dir !== "string") {
            continue;
          }

          const configDir = join(dir, ".config");
          const hasConfigFiles = configFiles.map(([, f]) => existsSync(join(ROOT, configDir, f)));
          if (hasConfigFiles.every((has) => has === false)) {
            continue;
          }

          let pkg: object | null;
          try {
            pkg = readJsonObject(dir, "package.json");
          } catch {
            continue;
          }

          const pkgName = pkg && "name" in pkg && typeof pkg.name === "string" ? pkg.name : dir;
          // 設定が 1 つだけのパッケージに分割用の接尾辞を付けると、client が "client (browser)" になって --project の指定が変わるためです。
          const withSuffix = hasConfigFiles.every((has) => has === true);
          const createProject = (suffix: string, config: string): TestProjectConfiguration => ({
            root: dir,
            test: { name: `${pkgName}${withSuffix ? suffix : ""}` },
            extends: join(configDir, config),
          });

          for (let i = 0; i < configFiles.length; i++) {
            const configFile = configFiles[i];
            if (configFile && hasConfigFiles[i]) {
              const [name, config] = configFile;
              yield createProject(` (${name})`, config);
            }
          }
        }
      })(),
    ],
  },
  staged: { "*": "vp check --fix" },
});
