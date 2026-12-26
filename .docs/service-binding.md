# Service Binding で別の Worker から API を呼び出す

同じ Cloudflare アカウントの Worker から、利用者のアクセストークンで Open Base を呼び出せます。`ServiceBindingEntrypoint` は RPC 専用で、公開 URL はありません。

## 呼び出し元の設定

呼び出す側の Worker の Wrangler 設定に次の項目を追加します。`service` は Open Base の Worker 名に置き換えます。

```json
{
  "services": [
    {
      "binding": "API",
      "service": "your-api-worker-name",
      "entrypoint": "ServiceBindingEntrypoint"
    }
  ]
}
```

## アクセストークンの設定

- 発行者には `IDENTITY_ACCESS_TOKEN_ISSUER` を使います。未設定なら `IDENTITY_ISSUER` を使います。検証鍵には `IDENTITY_JWKS` を使い、未設定なら発行者の OpenID Connect Discovery から取得します。
- `SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE` に RPC 専用の宛先を指定します。空、未設定、または `IDENTITY_AUDIENCE` と同じ値なら RPC を拒否します。`IDENTITY_ACCESS_TOKEN_AUDIENCE` と同じ値なら、RPC と HTTP API の両方で外部アクセストークンを拒否します。
- トークンは外部 IdP が EdDSA で署名した `at+jwt` を使います。`aud` には RPC 専用の宛先だけを指定します。この宛先を含むトークンは HTTP API では使えません。
- `sub`、`client_id`、`scope`、`iat`、`exp`、`jti` が必要です。`sub` から有効な本人のアカウントを特定します。委任や交換を示す `act` があるトークンは拒否します。

## プロフィールを取得する

`env.API.whoami(accessToken)` は本人のアカウント ID を返します。`request` は呼び出しごとに同じ検証を行うので、事前の `whoami` は省略できます。

```ts
const response = await env.API.request(accessToken, {
  method: "GET",
  path: "/company/current-profile",
})
const profile = response.ok && response.status === 200 && !response.truncated ? response.body : null
```

## 要求の組み立て方

`request(accessToken, input)` の `input` には次の項目を渡せます。

- `method` は `GET`、`HEAD`、`POST`、`PUT`、`PATCH`、`DELETE` のいずれかです。
- `path` は HTTP API の URL からオリジンと `/api` を除いた、`/` で始まるパスです。`.` や `..` の区間、クエリ、フラグメントは使えません。日本語などは呼び出し元でパーセントエンコードします。
- `query` は文字列の値を持つオブジェクトで、最大 100 件です。
- `body` は JSON に変換したときに 1 MB までの値です。`GET` と `HEAD` では省略します。
- `idempotencyKey` は `Idempotency-Key` ヘッダーとして送る小文字の UUID です。評価期間の作成など、冪等キーが必要な操作で指定します。同じ要求を再送するときは同じキーを使います。

呼び出し元は利用者に公開する操作を選びます。本人を指定したり、`If-Match` や再認証用の任意のヘッダーを渡したりすることはできません。ブラウザ用のログインコードなど、別の資格情報を発行する経路も制限されます。

## 応答の読み方

- `whoami` の成功時は `{ ok: true, account: { accountId } }` が返ります。
- `request` で API が応答すると `{ ok: true, status, headers: { contentType }, body, truncated }` が返ります。本人が HTTP API を呼んだ場合と同じ入力検証、認可、監査が適用されます。権限が足りない場合も `ok` は `true` なので、`status` が 403 かどうかを確認します。
- `body` は JSON なら解析した値、それ以外は文字列、本文がなければ `null` です。1 MB を超えると先頭 1 MB までの文字列を返し、`truncated` が `true` になります。本文の読み取りに失敗した場合は `body` が `null`、`truncated` が `true` になります。
- どちらのメソッドも、認証や入力の検証で拒否すると `{ ok: false, reason: "rejected" }` を返します。検証鍵や DB が一時的に使えない場合などは `reason` が `"unavailable"` になります。

レート制限は接続元 IP ごとに適用されます。RPC には接続元 IP がないため、すべての RPC と接続元 IP のない HTTP 要求が一つの枠を共有します。
