# Open Base

Open Base は、会社の業務アプリを作るためのオープンソースの TypeScript ライブラリです。必要な部品を導入先のアプリに組み込み、従業員と組織の台帳を共有しながら、勤怠・営業・会計などの機能を組み合わせられます。

単体で運用を完結させる製品ではありません。不正アクセスの検知と通知、バックアップ、業務の画面、法令の判断などは導入先で用意します。公開前に[導入先が用意するもの](.docs/adopter-responsibilities.md)を確認してください。

業務の記録や検索には MCP または HTTP API を使います。承認・却下・差し戻しは、担当者がブラウザの専用画面で行います。

## できること

- [目標管理と評価](.docs/features/talent/performance-review.md)では、従業員が目標や自己評価を提出し、上長が承認待ちの評価票を確認できます。
- 承認済みの見積と顧客の合意をもとに[受注](.docs/features/commerce/orders.md)を記録し、明細を[複数の案件](.docs/features/work/client-project.md)に割り当てられます。
- [社内図書の貸出台帳](.docs/features/app/connected-apps.md#図書貸出の操作例)を MCP で作れます。社員が本を借りると、従業員名簿と連携して借り手を自動で記録します。

[小さな会社の一年](.docs/business-year.md) · [業務の受入条件](.docs/operational-acceptance.md) · [機能一覧と実装状況](.docs/features/index.md) · [業務ごとの設定例](.docs/deployment.md#業務を有効にする) · [別のアプリでライブラリを使う](packages/core/README.md#別のアプリから使う)

## ローカルで起動する

Node.js 24.12 以上、Vite+（`vp`）、pnpm、portless が必要です。開発には空のローカル D1 を使い、実データや本番の秘密値は持ち込まないでください。

リポジトリのルートで次のコマンドを実行し、Cloudflare Workers と D1 をローカルで起動します。

```sh
vp install
pnpm --dir apps/web run setup:dev-vars
pnpm --dir apps/web run db:migrate:local
portless
```

<https://base.localhost/api/system/health> で `{"status":"ok"}` が返れば起動完了です。

初回はサーバーを起動したまま、別のターミナルで[管理者と会社を初期化](.docs/setup.md)します。[サンプルの会社情報](examples/company.json)を使い、表示された招待 URL からパスキーを登録します。

## MCP で試す

ローカルの MCP クライアントで [`.mcp.json`](.mcp.json) の `base` を有効にします。ツール一覧はログイン前でも取得でき、無効にした機能のツールも含みます。業務の操作には CLI でログインした本人の権限が適用されます。

- [小さな会社での日々の確認](.docs/small-company.md)では、`get_my_workday` で自分の判断待ち、作業、未読数を確認できます。
- [目標管理と評価](.docs/features/talent/performance-review.md#mcp-で評価票を提出する)は標準で有効です。`list_review_sheets` で自分の評価票を取得できます。初期化直後は空の一覧が返ります。
- [図書貸出](.docs/features/app/connected-apps.md#図書貸出の操作例)を試すには、`apps/web/.env` に `ENABLED_OPT_IN_APPS=collection` を設定してサーバーを再起動します。`change_collection` の `command` に[台帳の定義例](examples/library.json)を渡すと、下書きが作成されます。

### 以前のツール名を使っている場合

`tools/list` で一覧を取り直してください。説明に「[非推奨]」とある旧名も引き続き呼び出せます。保存した手順や自動実行の設定には、説明にある移行先の名前を使ってください。たとえば `review_sheets_list` の移行先は `list_review_sheets` です。ツールごとに実行を許可するクライアントでは、新しい名前の許可も確認してください。

[新旧の対応表](apps/web/src/mcp/deprecated-tool-names.ts) · [公開名の決め方](.docs/decisions/047-mcp-public-names.md)

## 開発と検証

- [`packages/core`](packages/core/README.md) に業務ルール、Drizzle のスキーマ、D1 のマイグレーションがあります。
- [`apps/web`](apps/web/src) は Hono で HTTP API、リモート MCP、認証と承認の画面を提供します。
- [`apps/cli`](apps/cli) の `base` コマンドで初期化、サインイン、アカウントと従業員の管理を行います。

[設計](.docs/architecture.md) · [境界の地図](.docs/boundaries/index.md) · [コードの分け方](.docs/contexts.md) · [開発規約](AGENTS.md)

変更後は次の順に実行します。テストにはローカル D1 を使った受入試験も含まれます。

```sh
vp run check
vp run test
```

整形には `vp run format`、リントには `vp run lint`、ローカルビルドには `vp run build` を使います。

## 導入先での接続と運用

- [導入先が用意するもの](.docs/adopter-responsibilities.md)
- [HTTP API の仕様と旧 URL からの移行](.docs/api-schema.md)
- [リモート MCP の接続方式](.docs/features/system/connection-profiles.md)
- [別の Worker からの呼び出し（Service Binding）](.docs/service-binding.md)
- [導入先の配備例](.docs/deployment.md#導入先でサーバーを動かす場合)と[運用監視](.docs/features/system/observability.md)

## リリース

開発は `main` で行い、公開済みの版を `release` で管理します。Open Base 自体はデプロイしません。導入先で使う版と機能を選んでください。[リリース手順](.docs/deployment.md#リリース)と[変更履歴](CHANGELOG.md)を参照してください。

## ライセンス

[MIT License](LICENSE) で公開しています。
