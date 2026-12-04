# inspect-lite

[ドキュメント](https://tai-kun.github.io/inspect-lite/)

TypeScript パッケージを公開するための pnpm モノレポです。

## セットアップ

[mise](https://mise.jdx.dev/) をインストールし、リポジトリーのルートで次のコマンドを実行します。

```sh
mise install
pnpm install
pnpm exec skills experimental_install
pnpm exec playwright install --with-deps
```

Node.js は 22.23.5 以上の 22 系、24.22.3 以上の 24 系、26.13.1 以上の 26 系、または 27 系以上が必要です（24 系を推奨）。

## 開発

```sh
mise run test:check   # ルートの検証
mise test             # 全パッケージのテスト（test:check を含む）
mise check            # コードの自動修正とワークスペースの整列
mise update           # 依存関係・ツール・スキルの更新
mise build            # 全パッケージのビルド
mise web              # ドキュメントの開発サーバーを起動
```

- カバレッジを取得する場合は、対象パッケージで `mise run test:coverage` を実行します。

## リリース

GitHub Actions の「リリース」ワークフローを手動で実行します。初回公開時には、npm の trusted publishing の設定が必要です。

## 依存関係の更新

「依存関係の更新」ワークフローが 3 日おきの 12:00（JST）に `mise update` を実行し、差分があれば「依存関係の更新」という Issue を作成または更新します。Issue は使い回されるため、更新のたびに Issue が増えることはありません。

- 手動で実行する場合は、Actions の「依存関係の更新」を選び、必要なら `dry-run` を有効にします。
- 取り込むには、ローカルで `mise update` を実行し、差分を確認してからコミットします。ワークフローはブランチを push しないため、必要な権限は `issues: write` だけです。
- 完全な差分は、実行結果の `update.patch` アーティファクト（7 日間保持）に含まれます。

## Bun ランタイムでのテスト

基本ランタイムは Node.js ですが、パッケージに `.config/vite.bun.config.ts` を配置すると CI（`scripts/ci/run-package-tests.mjs`）が自動的に検出し、`bun run --bun vp test run` で Bun ランタイム上のテストを実行します。

Bun でのテストを有効にする手順は次のとおりです。

1. **Bun をツールに追加する**

   ルートの `.config/mise.toml` の `[tools]` に `bun` を追加し、`mise install` を実行します。GitHub Actions でも `mise-action` により自動でインストールされます。

   ```toml
   [tools]
   bun = "1"
   jq = "1"
   node = "24"
   pnpm = "12"
   ```

   `vite.bun.config.ts` が存在するのに `bun` コマンドが見つからない場合、`scripts/ci/run-package-tests.mjs` はエラーで終了します。

2. **パッケージに `.config/vite.bun.config.ts` を作成する**

   対象パッケージの `.config/vite.node.config.ts` を参考に `.config/vite.bun.config.ts` を作成します。複数ランタイムでカバレッジを出力する場合は、`coverage.reportsDirectory` を `./coverage/bun` のように分けてください（既存は `./coverage/node`・`./coverage/browser`）。`Bun.*` など Bun 固有の API を利用する場合は、`@types/bun` の追加と `tsconfig` の `types` 設定もあわせて行います。

3. **ランタイム固有テストを追加する場合の除外設定（任意）**

   `*.server.test.ts(x)` は Node.js・Bun 共通のサーバーテストとしてそのまま共有できます。特定のランタイムだけで実行するテスト（例: `*.bun.test.ts` や `*.node.test.ts`）を追加する場合は、他ランタイムの設定ファイルの `test.exclude` に除外パターンを追加してください。

   - `.config/vite.node.config.ts`: `tests/**/*.bun.test.ts`（React 利用時は `.tsx` も）を `exclude` に追加
   - `.config/vite.bun.config.ts`: `tests/**/*.client.test.ts` や `tests/**/*.node.test.ts` を `exclude` に追加
   - `.config/vite.browser.config.ts`: `tests/**/*.bun.test.ts` や `tests/**/*.node.test.ts` を `exclude` に追加

4. **ローカル実行・リリース時テスト用にパッケージの `.config/mise.toml` を更新する（任意）**

   `ci.yml` は `.config/vite.bun.config.ts` を自動検出するため変更不要ですが、ローカルの `mise test` や `release.yml` でも Bun テストを実行する場合は、対象パッケージの `.config/mise.toml` にタスクを追加します。

   ```toml
   [tasks.test]
   description = "テストを実行します。"
   run = [{ task = "test:node" }, { task = "test:bun" }, { task = "test:check" }]
   env = { CI = 1 }

   [tasks."test:bun"]
   description = "Bun 向けテストを実行します。"
   run = "bun run --bun vp test --config ./.config/vite.bun.config.ts"

   [tasks."test:coverage:bun"]
   description = "Bun 向けテストのカバレッジを取得します。"
   run = "bun run --bun vp test run --coverage --config ./.config/vite.bun.config.ts"
   ```

- ルートの `.config/vite.config.ts` の `TEST_CONFIG_FILES` は Node.js 上の `vp test` 用であるため、`vite.bun.config.ts` は追加しないでください。
