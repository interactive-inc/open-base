# 管理者と会社の初期化

空のローカル D1 に、最初の管理者とサンプルの会社を登録します。`bootstrap` はログイン前に管理者アカウントを作り、ログイン後にその人を会社の従業員として登録します。

## 管理者アカウントを作る

`portless` を起動したまま、別のターミナルでリポジトリのルートを開きます。以下は既定のパスキーを使う例です。パスワードや OIDC を使う場合は、先に「サインイン方式を変更する」の設定を済ませます。

CLI は Web の `.env` を自動で読み込みません。`setup:dev-vars` で生成した初期化用トークンを環境変数で渡し、再試行に使う UUID を一度だけ発行します。

```sh
export BASE_API=https://base.localhost
export BOOTSTRAP_TOKEN="$(node --env-file=apps/web/.env -p 'process.env.BOOTSTRAP_TOKEN ?? ""')"
COMMAND_ID=$(node -p 'crypto.randomUUID()')
```

`pnpm --dir` で作業ディレクトリが変わるため、会社情報は絶対パスで指定します。実際の会社情報を記入したファイルはリポジトリの外に置いてください。

```sh
pnpm --dir apps/cli start bootstrap --email you@example.com \
  --company-data "$PWD/examples/company.json" \
  --idempotency-key "$COMMAND_ID"
```

表示された招待 URL をブラウザで開き、パスキーを登録します。

## CLI にログインする

同じターミナルで実行します。ブラウザでサインインし直し、表示されたコードが CLI のコードと一致することを確認して承認します。

```sh
pnpm --dir apps/cli start login
```

## 会社を登録する

ログインに成功したら、同じターミナルで先ほどの `bootstrap` をもう一度実行します。通信が途切れても、同じ会社情報と `COMMAND_ID` で再試行できます。

```sh
pnpm --dir apps/cli start bootstrap --email you@example.com \
  --company-data "$PWD/examples/company.json" \
  --idempotency-key "$COMMAND_ID"
pnpm --dir apps/cli start whoami
```

`whoami` で自分のプロフィールを確認できたら、`apps/web/.env` から `BOOTSTRAP_TOKEN` の行を削除します。ターミナルで `unset BOOTSTRAP_TOKEN` を実行し、サーバーを再起動してください。次回からは `portless` で起動し、セッションが切れたときに `login` します。

## ローカルの接続先と設定

- ホスト名は `portless.json`、Worker のローカル設定は `apps/web/wrangler.local.json` で指定します。`vp run dev` は中継なしでサーバーだけを起動します。直接の接続先は `http://127.0.0.1:18787` です。
- 接続先のオリジンと `API_ORIGIN` を一致させます。Access の検証を省略できるのは、`ACCESS_MODE=local` かつ所定のローカルオリジンを使う場合だけです。パスキーは IP アドレスでは使えません。
- CLI は `BASE_API` に指定したオリジンごとにセッションを保存します。URL に `/api` は付けません。コマンドの一覧は `pnpm --dir apps/cli start --help` で確認できます。
- ローカル MCP は `.mcp.json` から Node.js と tsx で `apps/web/local-mcp.ts` を起動し、標準入出力で通信します。接続先は `https://base.localhost` に固定です。OS が信頼する証明書を使い、資格情報は `.mcp.json` に書きません。
- `setup:dev-vars` は既存の `apps/web/.env` に署名鍵や一部の暗号鍵が不足していれば追加します。削除した `BOOTSTRAP_TOKEN` は再発行しません。

## サインイン方式を変更する

配備ごとに `SIGN_IN_METHOD` で一つの方式を選びます。未設定なら `passkey` です。選ばなかった方式の入口は 404 を返し、未知の値を指定するとサインインできません。

ローカル設定は Git 管理外の `apps/web/.env` に置きます。配備先では `SIGN_IN_METHOD`、`IDENTITY_ISSUER`、`OIDC_CLIENT_ID` を公開設定に、`PEPPER_SECRET` と `OIDC_CLIENT_SECRET` を秘密値に分けます。

### パスワード

サーバーに `SIGN_IN_METHOD=password` と `PEPPER_SECRET` を設定します。CLI では環境変数 `BASE_BOOTSTRAP_PASSWORD` に初期パスワードを設定し、両方の `bootstrap` に `--sign-in-method password` を付けます。パスワードを引数や履歴に残さず、初期化後は環境変数も解除してください。

### OIDC

1. サーバーに `SIGN_IN_METHOD=oidc`、発行者の URL を `IDENTITY_ISSUER`、クライアント ID を `OIDC_CLIENT_ID` に設定します。発行者には HTTPS を使います。手元の開発用 IdP には `http://localhost` も使えます。
2. IdP に戻り先 `https://<host>/api/auth/oidc/callback` を登録します。認可コードと PKCE を使い、機密クライアントでは `OIDC_CLIENT_SECRET` も設定します。
3. 両方の `bootstrap` に `--oidc-subject` で初期管理者の `sub` を渡します。サインインできるのは、ID トークンの `sub` に有効な OIDC の登録があるアカウントだけです。

再認証が必要な管理操作はサインインから 5 分以内に行います。OIDC での CLI ログインと再認証には、IdP が `max_age=0` に応じ、ID トークンの `auth_time` で認証時刻を示せる必要があります。時刻を確認できない場合は通常のログインだけを受け付けます。

## アカウントの追加と復旧

- パスキー方式では管理者がパスキー用の Identity を作り、招待 URL を本人に渡します。OIDC 方式では IdP の `sub` を指定して Identity を作ります。
- 従業員も同時に登録する `POST /api/company/employee-registrations` では、パスワード方式なら `password`、OIDC 方式なら `oidc_subject` を指定します。パスキー方式では招待 URL を本人に渡します。別の方式の資格情報を混ぜると登録できません。
- `role` を省くと、所属する部署とチームに付いたロールだけが適用されます。
- パスキーを紛失した場合は、管理者が `POST /api/system/accounts/{accountId}/passkey-enrollments` で招待を再発行します。必要な権限は[[features/system/identity|認証とアカウント]]に従います。
- 全管理者がサインインできない場合は、一時的に `BOOTSTRAP_TOKEN` を設定し、`POST /api/system/passkey-recoveries` で復旧用の招待を発行します。復旧後はトークンの設定を削除します。
- 招待で復旧すると、以前のパスキーとセッションは失効します。既存の鍵を残すには、本人がサインインし直して鍵を追加します。
