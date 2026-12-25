# Core

各contextの編集時は `packages/core/src/README.md` と対応するcontextの規約も適用する。パスはリポジトリのルートを基準とする。

本番コードはappsのモジュールを参照しない。HTTPやMCPの処理は各アプリに置く。新しいソースを追加するときはWeb側の所有境界検査とテストの対象に含まれることを確認する。

## 参照のしかた

アプリとscriptsはcoreをpackage名で参照する。`package.json` の exports はsrcの構造を写し、`@open-base/core/<分類>/...` は `src/contexts/<分類>/...`、`@open-base/core/lib/...` は `src/lib/...`、`@open-base/core/database/...` は `src/database/...` のファイルを指す。exports が `.ts` を補うため拡張子は書かない。ディレクトリの `index.ts` には解決しないため、ファイルまでの経路を書く。

core内もpackage名で自分のファイルを参照する。配布する型定義に別名が残らず、利用側でも同じ名前で解決できる。`@/` と `@tests/*` はcoreのテストがwebのテスト補助を使うときだけに使う。`tsconfig.build.json` は別名を持たないため、テスト以外のコードに別名が入ると型検査が失敗する。`lib` は `ES2023` に固定し、テスト以外のコードにES2024以降の標準の機能が入ったときも失敗させる。利用側が `ES2023` の設定のまま使えるようにするため。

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

export default {
  async fetch(_request: Request, env: { DB: D1Database }) {
    const db = drizzle(env.DB, { schema })
    const accounts = db.select().from(schema.systemAccounts).limit(1)
    const [result] = await env.DB.batch([toD1Statement(env.DB, accounts)])
    return Response.json({ id: crypto.randomUUID(), rows: result.results })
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

wranglerはDBごとに一つの `migrations_dir` しか読まない。アプリが自分の表を持つ場合は、coreのSQLを名前と内容を変えずにアプリのmigrationの場所へ写し、アプリのmigrationは別の名前で同じ場所に置く。coreを更新したときは増えたSQLだけを写す。一つのファイルは一つのtransactionで当てる（wranglerはそうする）。外部キーの確認を終わりまで遅らせて表を作り直すSQLがあり、文ごとに確定すると途中で止まる。適用済みのSQLは書き換えない。

### contextを使う

公開の入口は分類ごとの経路で、`@open-base/core/<分類>/<context>/<層>/...` は `src/contexts` の同じ経路のファイルを指す。`lib` と `database` は `@open-base/core/lib/...` と `@open-base/core/database/...` で参照する。

- domainの値、schema、純粋な関数はそのまま呼べる。
- Application と Infrastructure は `@open-base/core/lib/database/execution-context` の `Context` を共有し、再定義しない。Infrastructure は `constructor(private readonly c: Context)` だけを使う。Application で追加の依存を受け取る場合だけ、同じファイルに非公開の `type Deps` を定義し、第2引数を `private readonly deps: Deps` にする。
- 共通の技術部品はリクエスト開始時に `c.var` に用意し、同じ実行環境を渡す。台帳の操作には認可済みの主体と監査を設定した `c.var.revisions` を使う。設定する項目は `lib/d1/revision-access` の `RevisionAccess` で、`withRevisionAccess` に渡す。
- 監査をどの表に残すかは、`audit` を渡す側が決める。業務は、対象の種類とID、版、操作の名前を一つのまとまりで渡し、返された文を書き込みと同じバッチに並べる。変更の前後（`before`、`after`）、補足（`metadata`）、理由の符号（`reasonCode`）、記録のID（`eventId`、対象が自分の行に持つとき）は、業務が要るときだけ渡す。版を持たない対象は `revision` を省く。渡されたものは必ず残す。Systemの監査に残すなら、`system/audit` の `PrepareChangeAudit` が文にする。`audit` は書き込みと、監査を残すと決めた閲覧（添付の取り出し）のときだけ呼ばれるので、一緒に確定したいほかの文も返してよい。監査を残さない台帳（`target` が `null`）からは呼ばれない。
- 権限と在籍は、入口が先に確かめ、同じ条件を `guards` の文でも渡す。`guards` は読み書きと同じバッチに並び、条件が外れるとバッチごと止まる。D1の誤りは文しか持たないので、止める文は `SELECT CASE WHEN <条件> THEN 1 ELSE json_extract('{}', '<理由>') END` の形にし、理由の名前を誤りの文に残す。`batchGuard` の文は業務の検査と同じ誤り（`malformed JSON`）になり、理由を読めないので、利用側が作る `guards` には使わない。Coreが返す照合の文には、会社の資格の照合（`CompanyAuthoritySnapshotGuard`）のように理由の名前を持たないものがある。`c.var.revisions` の操作は、`guards` が止めた誤りをそのまま投げる。自分でバッチを組む Repository は、返す失敗の `cause` に残すことがある。利用側は、この二か所から理由を読む処理を一つ持つ。
- 会社の台帳、人事発令、人事変更の申請の保存も、この `guards` と `audit` を使う（`.docs/decisions/024-save-company-changes-with-actor-and-audit.md`）。主体を渡していない実行環境からは保存できない。`guards` が断った失敗には、ほかの保存の失敗と同じ符号が付くので、利用側は `cause` の理由を読んで403にするか、一度だけ実行し直して入口の確かめに断らせる。
- 添付も、この `guards` と `audit` を使う（`.docs/decisions/025-keep-attachments-in-their-own-tables.md`）。預ける、取り出す、保全する、消去する操作は、入口が権限を確かめて主体を渡す。業務の証拠として紐付ける `SystemAttachmentEvidence` は、返す文を業務の書き込みと同じバッチに並べる。紐付けた後は `ReadLinkedAttachment` で開く。Systemは業務の認可を知らないので、記録を読める人かと、版が指す添付かは、呼ぶ業務が確かめる（`.docs/decisions/039-return-linked-files-through-their-record.md`）。表は `system_attachments` と `system_attachment_preservations` の二つで、保全を使わなくても両方要る。承認した案件で消去する操作（`AttachmentErasureRequestAdapter` と `ExecuteAttachmentErasureAdapter`）を使うなら、案件と承認の表も要る。検査をしない配備は、`ATTACHMENT_SCAN_NOT_CONFIGURED` を `true` にして `StoreAttachment` の `storage.env` に渡す。
- 添付の本体は、預ける時も返す時も流れで渡す（`.docs/decisions/036-seal-attachments-in-chunks-and-stream-them.md`）。預ける流れは、要求の本体や `Blob` のようなバイトの流れに限り、大きさを先に渡す。返す流れは途中で失敗することがある。応答にする時は `FixedLengthStream` に通し、足りないことを受け取る側に伝える。どちらもWorkersだけが持つ部品（`FixedLengthStream`、`DigestStream`、`readAtLeast`）を使うので、Nodeで動かす試験には代わりを足す。
- 添付の掃除は `PurgeUnlinkedAttachments`、本体の照合は `ReconcileAttachments` を定期に呼ぶ。照合は欠損と次の位置を返すだけなので、位置を覚えることと知らせることは利用側が書く。
- 作業の依頼（`work/task`）は、入口が確かめた操作する人を `SystemWorkAuthorization` で受け取る。直前の本人確認を求めるかは入口が決め、`isReauthenticated` で渡す。求めない入口は常に `true` を渡し、版の再認証の印（`stepUpGrantId`）は `null` のままでよい。担当者と引き継ぎ先（`recipient`）も入口が読み、エージェントを担当者にできるかを決める。`audit` に渡る `eventId` は版の `audit_event_id` にも残るので、同じIDで監査を残す。
- 評価（`talent/review`）は、入口が確かめた操作する人を `ReviewSession` で受け取る。`permissions` には、`talent/review` の `permissions.ts` の名前で、その人が今持つ権限を渡す。操作の権限（`review:manage`、`review:write`、`review:decide`）は入口が確かめ、シートを読む権限（`review:read` と `review:read:all`）は評価が確かめる。版の履歴には、`c.var.revisions.access` の `requestId` が残る。
- `createContext` には、Workerの束縛（`env.DB`）か、`withSession` が返すsessionを渡す。Coreが使う操作は `prepare` と `batch` だけにしてある（`lib/d1/d1-connection` の `D1Connection`）。利用側の問い合わせがsessionを使うなら、同じsessionを渡す。別の接続で書いた変更は、そのsessionの次の読み取りに見えないことがある。
- 別のcontextへは各contextの `interface` が公開する操作を使う。
- 書込みは各所有者が返す文を一つの `db.batch` に並べて原子的に実行する。`BatchStatement` で返る文（通知と承認）は、D1のバッチに並べる前に `toD1Statement` で変える。止まった理由は `isAbortedByGuard(error, "<理由>")` で見分ける。この形にした訳は `.docs/decisions/005-drizzle-built-d1-statements.md` にある。

### 承認を業務の書込みと一緒に保存する

承認の操作は、案件を読み、変化を文にし、業務の文と同じバッチで保存する、の三つに分かれる。部品は `contexts/system/workflow` の `interface` にある。

```ts
const workflowCase = await new FindWorkflowCase(c).execute({ caseId })
const decided = new PrepareWorkflowDecision(c).execute({ workflowCase, ...decision, nextTask })
const saved = await new SaveWorkflowCase(c).execute({
  before: guards,
  statements: decided.statements,
  after: records,
})
```

- `PrepareWorkflowStart`（申請と再提出）、`PrepareWorkflowDecision`（判断）、`PrepareWorkflowCancellation`（取り下げ）、`PrepareWorkflowReassignment`（付け替え）、`PrepareWorkflowGrant`（実行の許可）、`PrepareWorkflowExecution`（許可を使う実行）は、進めた後の案件 `workflowCase` と、保存する文 `statements` か、断った理由の `Error` を返す。何も書き込まない。
- 案件の結果は、保存する前に `workflowCase.status` と `workflowCase.pendingTask` で分かる。承認になったときだけ足す業務の文を、同じバッチに並べられる。
- 続けて呼ぶときは、返った `workflowCase` を次へ渡し、最後に返った `statements` だけを保存する。前の変化も含んでいる。承認と同時に許可を出し、後で本人が使う手続きは、`PrepareWorkflowDecision` の後に `PrepareWorkflowGrant` を呼ぶ。
- 承認済みであることを読んで確かめる業務の文は `before` に、進んだ後の状態を読む文は `after` に置く。Drizzleのバッチに自分で並べるときも同じ順にする。
- 読んだ後に案件が変わっていれば `workflow_case_changed`、判断する人、候補、許可を受ける人、許可を使う人が今は有効でなければ `workflow_account_unavailable` の理由でバッチが止まる。`SaveWorkflowCase` は、どちらもその符号の `ConflictError` で返す。読むところから一度やり直せば、同時に届いた判断も数えられる。
- 誰が判断できるか、次の段階の候補は誰かは、呼ぶ業務が決めて渡す。段階を閉じる条件、次を開く条件、状態の移り方は `WorkflowCaseEntity` だけが決める。

判断の委任は、`CreateDelegation` で作り、`RevokeDelegation` で取り消し、`ListDelegations` で読む。`CreateDelegation` は、効く手続きを `procedureKey`（限らなければ `null`）に、効く案件の対象と版を `subject` に受け取る。`subject` は省ける。このリポジトリのAPIは手続きと期間だけで限り、`subject` を渡さない。一つの記録の判断だけを任せたい利用側が、案件を始めたときと同じ `subject` を渡す。両方を渡した委任は、どちらにも合う判断だけに効く。

### ソースを写して使う

npmに公開する前でも、使うcontextだけを利用側のリポジトリへ写せば使える。写す範囲は `src` の中のcontextと、そこからimportで届くファイルで、HTTP、MCP、画面、認証の組み立ては含まない。どの入口を持つかは利用側が決める。判断は `.docs/decisions/023-share-contexts-by-copy.md` に書く。

```sh
pnpm run copy:contexts --out ../app/packages/open-base contexts/system/notification lib/database/create-context.ts
```

- リポジトリのルートで実行する。`--out` に利用側のpackageの場所を渡し、その後に写す入口を `packages/core/src` からの経路で並べる。入口はcontext、その中のフォルダ、一つのファイルのどれでもよい。
- `<出力先>/src` に、元と同じ構造と中身で写す。`<出力先>/manifest.json` に、package名、版、入口、写した全ファイルの経路と中身のSHA-256を書く。
- 並べた入口が写しの全部になる。前に写して今回は要らないファイルは、manifestを見て消す。入口を省くと、前と同じ入口で写し直す。
- 写した先で中身が変わったファイルがあると、名前を挙げ、何も書かずに止まる。manifestに載っていないファイルには触らない。

`package.json` と `tsconfig.json` は利用側が持つ。`name` を `@open-base/core` にし、`exports` には、このpackageの `package.json` から写した分類と `lib`、`database` の行だけを書く。写しの中のimportはそのまま解決する。依存には `drizzle-orm` と `zod` を、写したファイルが使うときは `jose` も、このpackageの `package.json` に合う版で入れる。

```json
{
  "name": "@open-base/core",
  "private": true,
  "type": "module",
  "exports": {
    "./system/*": "./src/contexts/system/*.ts",
    "./lib/*": "./src/lib/*.ts",
    "./database/*": "./src/database/*.ts"
  }
}
```

写しは次の決まりで保つ。

- 写したファイルを利用側で編集しない。利用側の試験で `src` をmanifestと照らし、中身の変更、足したファイル、消したファイルを見つける。
- 直したい所は、先にこのリポジトリを直してから写し直す。利用側だけの振る舞いは、写しの外に書く。
- 利用側にある良い作りは、製品の名前と決まりを除いた汎用の形で、先にこのリポジトリに入れてから写す。
- 試験とREADMEは写さない。写しの中身は元と同じなので、中身の試験はこのリポジトリで済んでいる。利用側で変わるのは、D1の表、依存の版、入口からのつなぎ方で、利用側の試験で確かめる。
- 写しは利用側の整形と静的検査の対象から外す。整形の道具の版が違うと、書式だけの差分が出る。
- TypeScriptの `strict` と `noUncheckedIndexedAccess` で型検査を通す。`lib` は `ES2023` 以上にする。`noUnusedLocals` では、使わない `c` を受け取るクラスが誤りになる。この設定を使う利用側は、写しだけを別の `tsconfig.json` で検査し、そこから作った型定義を読む。

### 既存のD1に必要な表だけを足す

coreのmigrationの履歴は、稼働中の別製品のDBに流さない。履歴には使わない業務の表と、途中で作り直した表が混じる。代わりに、使う表の最終の形だけを取り出し、利用側のmigrationの一本として当てる。

```sh
pnpm run copy:tables --out ../app/packages/open-base/tables/notification.sql \
  system_notification_messages system_notification_deliveries system_notification_resource_scopes \
  --existing system_accounts --existing system_active_accounts
```

- 写したcontextのSQLと表の定義に出る表の名前を並べる。その表、表に付く索引とtrigger、その表を読むviewを、全てのmigrationを流した最終の形で書く。文は `--> statement-breakpoint` で区切る。`--out` のファイルが既にあれば書かずに止まる。
- `--out` が、先に `copy:contexts` で写した先（`manifest.json` のある所）の中なら、SQLの経路と中身のSHA-256をmanifestの `tables` に残す。写す先の外なら残さず、そのことを知らせる。写す先の `manifest.json` が壊れていれば、SQLを書かずに止まる。
- 利用側のmigrationには、取り出したSQLを中身を変えずに写す。利用側の試験では、取り出したSQLの要約値がmanifestの `tables` と同じことと、migrationの中身が取り出したSQLと同じことを確かめる。SQLと試験の期待を一緒に書き換えても、manifestとの違いで見つかる。
- 取り出し直すときは、古いSQLを消すか、別の名前で書く。無くなったSQLは、次に `copy:tables` で書くときにmanifestから外れる。`copy:contexts` は `tables` を変えない。
- 外部キー、trigger、viewが指すほかの表が足りないと、つながる先まで全て挙げて止まる。一緒に渡すか、前に足した表なら `--existing` で渡す。`--existing` の表はSQLに含まない。同じ形の表が、付くtriggerとその表を読むviewまで含めて既にあるときだけ使う。表とtriggerが読むviewが足りなくても知らせない。出すviewがほかのviewを読むときは、`--existing` に無ければ一緒に出す。
- `--existing` にはviewも渡せる。渡したviewの先の表は求めないので、読む表が元と違っていてよい。同じ名前と列のviewを、利用側が先に作る。
- 今も有効なアカウントは、view `system_active_accounts`（`account_id`、主体の種類の `kind`、`created_at`）だけから読む。アカウントの表の形が違う利用側は、自分の表の上にこのviewを作れば、通知と承認のコードと表をそのまま使える。`created_at` は、アカウントと主体が別の時刻に作られるなら、後の方にする。
- 権限は、view `system_account_role_bindings`（`id`、`account_id`、`group_id`、`role_id`、`resource_type`、`resource_id`、`created_at`、`revoked_at`）だけから読む。本人に付けたロールの表 `system_role_bindings` と、グループに付けたロールの表 `system_group_role_bindings` を合わせたもので、`group_id` が `null` なら本人に付けたロールになる。
- だれがどのグループの一員かは、view `system_group_members`（`group_id`、`account_id`）が答える。元のviewは会社の部署とチームの表を読む。会社の表を持たない利用側は、同じ名前と列のviewを自分の表の上に先に作り、`--existing system_group_members` を渡す。グループを使わないなら、行の無いviewでよい。

  ```sql
  CREATE VIEW system_group_members AS SELECT NULL AS group_id, NULL AS account_id WHERE 0;
  ```

- `system_group_members` を自分で作るときは、今の一員だけを返し、同じ人とグループの組を一度だけ返す。閉じたグループと抜けた人は入れない。要求ごとに読むので、アカウントから索引で引ける形にし、アカウントで絞れる表を左に置いて `CROSS JOIN` で結ぶ。順を任せると、全てのグループの割り当てから読み始めることがある。上のグループへたどるときは、元のviewと同じく、たどったIDを `json_each` で行にする。`IN` で書くと、DBが統計を取った後に、グループの表を全て読むことがある。
- 当てる前に、名前の衝突を確かめる。SQLが作る表、索引、trigger、viewの名前を、利用側のD1の `sqlite_master` と照らす。同じ名前の違う表があれば足さない。
- migrationが入れた行は含まない。行を持つ表を渡すと、コマンドがその名前を挙げる。ロールと権限の初めの行などは、利用側が決めて入れる。
- 後でcoreの表が変わったら、同じ表を取り出し直して前のSQLと比べ、変わった列、索引、triggerだけを直すmigrationを利用側で書く。適用済みのSQLは書き換えない。
