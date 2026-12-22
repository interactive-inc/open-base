# Core

各contextの編集時は `packages/core/src/README.md` と対応するcontextの規約も適用する。パスはリポジトリのルートを基準とする。

本番コードはappsのモジュールを参照しない。HTTPやMCPの処理は各アプリに置く。新しいソースを追加するときはWeb側の所有境界検査とテストの対象に含まれることを確認する。

## 参照のしかた

アプリとscriptsはcoreをpackage名で参照する。`package.json` の exports はsrcの構造を写し、`@open-base/core/<分類>/...` は `src/contexts/<分類>/...`、`@open-base/core/lib/...` は `src/lib/...`、`@open-base/core/database/...` は `src/database/...` のファイルを指す。exports が `.ts` を補うため拡張子は書かない。ディレクトリの `index.ts` には解決しないため、ファイルまでの経路を書く。

core内もpackage名で自分のファイルを参照する。配布する型定義に別名が残らず、利用側でも同じ名前で解決できる。`@/`、`@system/test/*`、`@tests/*` はcoreのテストがwebのテスト補助を使うときだけに使う。`tsconfig.build.json` は別名を持たないため、テスト以外のコードに別名が入ると型検査が失敗する。

webとscriptsの `@/` はwebのsrcだけを指す。webの型定義を作る `apps/web/tsconfig.build.json` だけは、coreのファイルも出力するためにpackage名をcoreのsrcへ写すpathsを持つ。

## 配布物

npmに配布するのは `dist`、`migrations`、`README.md` だけで、srcとテストは含めない。`vp pack` が `vite.config.ts` の `pack` の設定でsrcの構造のまま `dist` へJSと型定義を出す。`*.test.ts` と `*.test-support.ts` は出力しない。自己参照のimportはpackage名のまま残り、配布物の exports がdistの同じ経路へ解決する。

workspaceの中では `exports` がsrcを直接指すため、開発とテストでビルドは要らない。`pnpm pack` と `pnpm publish` は `prepack` で `vp pack` を実行し、`publishConfig.exports` に置き換えた package.json を配布物に入れる。`dist` はgitに入れない。

依存は次のように分ける。

- `drizzle-orm` と `zod` はpeerDependenciesにする。schemaの表、`toD1Statement` が受け取る問い合わせ、公開するzodのschemaは利用側の同じインスタンスと型で扱う必要があり、別の版が二重に入ると型と実行時の判定が食い違う。
- `jose` はcoreの内部でだけ使うためdependenciesにする。
- `@cloudflare/workers-types` は型の `D1Database` などにだけ使い、実行時には要らない。利用側は `wrangler types` で生成した型を使ってもよいため、optionalのpeerDependenciesにする。

配布物の検査は `pnpm --dir packages/core run check:package` で行い、`vp run check` にも含まれる。`pnpm pack` で作ったtarballを展開し、srcやテストが入っていないこと、migrationがあること、distの各ファイルのimportが相対参照、exports で解決できる自己参照、宣言した依存のいずれかであること、publintの指摘が無いことを確かめる。`vp pack --publint` は100文字を超える経路を含むtarballを正しく読めないため使わない。

## 別のアプリから使う

利用側はCloudflare WorkersとD1のアプリを想定する。coreと、peerDependenciesの `drizzle-orm` と `zod` を入れる。

```sh
pnpm add @open-base/core drizzle-orm zod
pnpm add -D @cloudflare/workers-types typescript
```

TypeScriptは `moduleResolution` を `Bundler` にし、`types` に `@cloudflare/workers-types` か `wrangler types` で生成した型を含める。importはファイルまでの経路を拡張子なしで書く。ディレクトリの `index` には解決しない。

```ts
import { drizzle } from "drizzle-orm/d1"
import { schema } from "@open-base/core/database/schema"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { uuidSchema } from "@open-base/core/lib/validation/uuid.schema"

export default {
  async fetch(_request: Request, env: { DB: D1Database }) {
    const db = drizzle(env.DB, { schema })
    const accounts = db.select().from(schema.systemAccounts).limit(1)
    const [result] = await env.DB.batch([toD1Statement(env.DB, accounts)])
    return Response.json({ id: uuidSchema.parse(crypto.randomUUID()), rows: result.results })
  },
}
```

### migrationを適用する

migrationの正本はpackageの `migrations` にある。番号順のSQLで、文は `--> statement-breakpoint` で区切る。`migrations/meta/_journal.json` が適用の順序を記録する。新規のDBに番号順にすべて適用し、稼働中の別製品のDBには適用しない。exports に `./migrations/*` と `./package.json` を置くため、スクリプトやテストは `@open-base/core/package.json` を解決してpackageの場所を求められる。

coreの表だけを使うアプリは、wranglerの設定のDBにpackageの場所を指定し、`wrangler d1 migrations apply` で適用する。

```jsonc
{
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "app",
      "database_id": "",
      "migrations_dir": "node_modules/@open-base/core/migrations",
    },
  ],
}
```

wranglerはDBごとに一つの `migrations_dir` しか読まない。アプリが自分の表を持つ場合は、coreのSQLを名前と内容を変えずにアプリのmigrationの場所へ写し、アプリのmigrationは別の名前で同じ場所に置く。coreを更新したときは増えたSQLだけを写す。適用済みのSQLは書き換えない。

### contextを使う

公開の入口は分類ごとの経路で、`@open-base/core/<分類>/<context>/<層>/...` は `src/contexts` の同じ経路のファイルを指す。`lib` と `database` は `@open-base/core/lib/...` と `@open-base/core/database/...` で参照する。

- domainの値、schema、純粋な関数はそのまま呼べる。
- Application と Infrastructure は `@open-base/core/lib/database/execution-context` の `Context` を共有し、再定義しない。Infrastructure は `constructor(private readonly c: Context)` だけを使う。Application で追加の依存を受け取る場合だけ、同じファイルに非公開の `type Deps` を定義し、第2引数を `private readonly deps: Deps` にする。
- 共通の技術部品はリクエスト開始時に `c.var` に用意し、同じ実行環境を渡す。台帳の操作には認可済みの主体と監査を設定した `c.var.revisions` を使う。
- 別のcontextへは各contextの `interface` が公開する操作を使う。
- 書込みは各所有者が返すD1の文を一つの `db.batch` に並べて原子的に実行する。理由は `.docs/decisions/005-drizzle-built-d1-statements.md` にある。

### ソースを写して使う

npmに公開する前でも、このディレクトリを丸ごと利用側のpnpm workspaceへ写せば使える。workspaceの中では exports が `src` を指すため、ビルドは要らない。

- このディレクトリを `node_modules` と `dist` を除いて利用側の `packages/` などへ写し、`pnpm-workspace.yaml` に加える。更新するときは同じ場所へ丸ごと上書きし、利用側でこのディレクトリの中を直接編集しない。
- 利用側の `package.json` に `"@open-base/core": "workspace:*"` と、peerDependenciesの `drizzle-orm` と `zod` を足す。
- coreの表は利用側の既存の表と同じ名前を持つことがあるため、既存のDBには適用せず、coreのための別のD1を割り当てる。その `migrations_dir` に写したディレクトリの `migrations` を指定する。
- coreはTypeScriptの `strict` と `noUncheckedIndexedAccess` で型検査を通す。利用側の型検査がcoreのソースも読むため、利用側がこれらの設定を使っていても通る。
- 写したディレクトリは利用側の整形と静的検査の対象から外す。整形の道具の版が違うと、書式だけの差分が出る。
