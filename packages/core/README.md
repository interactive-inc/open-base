# Core

各contextの編集時は `packages/core/src/README.md` と対応するcontextの規約も適用する。パスはリポジトリのルートを基準とする。

本番コードはappsのモジュールを参照しない。HTTPやMCPの処理は各アプリに置く。新しいソースを追加するときはWeb側の所有境界検査とテストの対象に含まれることを確認する。

## 参照のしかた

アプリとscriptsはcoreをpackage名で参照する。`package.json` の exports はsrcの構造を写し、`@open-base/core/<境界>/...` は `src/contexts/<境界>/...`、`@open-base/core/lib/...` は `src/lib/...`、`@open-base/core/database/...` は `src/database/...` のファイルを指す。exports が `.ts` を補うため拡張子は書かない。ディレクトリの `index.ts` には解決しないため、ファイルまでの経路を書く。

2027年1月2日より前の経路（`@open-base/core/accounting/invoice/...`、`@open-base/core/system/identity/...` など）は、`exports` が新しい場所へ向けるので今も使える。同じファイルに解決するので、前の経路と新しい経路を混ぜてもクラスは一つになる。新しく書くコードでは使わない。消すときは変更履歴で先に知らせる。

core内もpackage名で自分のファイルを参照する。配布する型定義に別名が残らず、利用側でも同じ名前で解決できる。`@/` と `@tests/*` はcoreのテストがwebのテスト補助を使うときだけに使う。`tsconfig.build.json` は別名を持たないため、テスト以外のコードに別名が入ると型検査が失敗する。`lib` は `ES2023` に固定し、テスト以外のコードにES2024以降の標準の機能が入ったときも失敗させる。利用側が `ES2023` の設定のまま使えるようにするため。

webとscriptsの `@/` はwebのsrcだけを指す。webの型定義を作る `apps/web/tsconfig.build.json` だけは、coreのファイルも出力するためにpackage名をcoreのsrcへ写すpathsを持つ。

### 分割転送を再開する

大きな添付を分けて送る場合は、最初に決めた全体のバイト数と分割サイズを再開時にも使います。番号は 1 から、位置は 0 から始まります。

```ts
import { AttachmentPartsValue } from "@open-base/core/attachment/attachment/domain/values/attachment-parts.value"

const parts = new AttachmentPartsValue({ byteSize: 15, partByteSize: 4 })
const receipts = [{ partNumber: 1 }, { partNumber: 3 }, { partNumber: 4 }]
for (const number of parts.missing(receipts)) {
  const range = parts.range(number)
  // 2 番だけが対象。range は { offset: 4, length: 4 }
}
```

`count` は分割数です。空のファイルも長さ 0 の 1 回分として扱います。`range` は範囲外の番号に `null` を返します。`missing` は受信順や重複に左右されず、未受信の番号を小さい順に返します。先頭の数件だけ必要なときは途中で読み取りを止められます。

送信を許可する人、サイズや分割数の上限、受領記録の保存は呼び出し側で決めます。同じ転送で確認した受領記録だけを渡し、保存先で組み立てる前に番号・サイズ・内容を検証してください。添付の保存 API や保存形式に変更はありません。

### 操作した人と代理実行を区別する

`@open-base/core/access/authorization/domain/values/operation-principal.value` の `OperationPrincipalValue` に認証済みの情報を渡します。通常は `accountKind`（`human`、`ai`、未認証なら `null`）と `delegated`（代理実行か）です。`kind` は人の本人のときだけ `human` になります。人の代理は `delegated_agent`、AI のアカウントは `autonomous_agent`、未認証は `anonymous` です。

機械用の資格情報であれば、関連するアカウントがあっても `machineKind` を指定します。`service` と `connector` は `service`、`agent` と種類が不明な `null` は `autonomous_agent` です。資格情報を検証する処理、代理実行かを判別する入口、操作の可否を決める処理は利用側に置きます。

### 端末とエージェントの稼働を調べる

`@open-base/core/access/identity/domain/values/agent-heartbeat-policy.value` の `AgentHeartbeatPolicyValue` に、予定からの猶予 `scheduledGraceMs`、最短の有効期間 `minimumWindowMs`、報告間隔の何回分を待つかを示す `intervals`、その追加の猶予 `heartbeatGraceMs` を渡します。時刻は同じ時計に合わせた ISO 形式の文字列を使います。

`evaluate(report, now)` は期限 `aliveUntil` と、その時点で応答があるとみなすかを示す `isAlive` を返します。次の予定 `nextReportAt` があれば予定を優先し、ない場合は `null` と最終時刻 `lastHeartbeatAt`、報告間隔 `heartbeatIntervalSeconds`（不明なら `null`）を渡します。停止記録 `stoppedAt` がある場合と期限に達した場合は応答なしです。`maximumWindowMs` には受け付ける予定と間隔の上限を渡して、一覧で読む期間を決めます。

端末と各エージェントを個別に評価します。実行者の本人確認、権限の検査、仕事を受けられる状態かの確認は呼び出し側で行います。

導入先に起動の台帳がある場合、`scheduledAt` は端末が指定した次回までの時間を上限内に収め、受信側の時計に移します。静的な `rejection` は報告者、稼働の指定、割当端末を照合し、`active` はその端末で応答のある最新の起動を選びます。`isApplied` は同じ端末で目的の版の適用に成功したときだけ真になります。

`@open-base/core/database/statements/access/identity/agent-heartbeat` の `agentHeartbeats.conflict` は、同じ起動の所有者を変えず、保存順が逆転したときに状態と追加列を一緒に守る更新条件を返します。受信時刻には同じ精度の UTC の値を使います。停止の扱いや連番の照合には `condition` を渡します。

既存の台帳がない場合は、定型業務の定義に `monitor` を設定できます。移行 `0179` で追加する表は起動ごとの最後の報告を持ちます。定義の識別子と版、機械の資格、担当、端末を保存時にも確かめます。

### 作業の二重着手を防ぎ、実績を集計する

`@open-base/core/work/task/domain/values/work-lease.value` の `WorkLeaseValue.claim` に、担当者、作業と依存先の状態、現在の実行枠と読んだ世代、新しい世代、期間を渡します。取得できなければ `null` が返ります。保存時にも読んだ世代を照合してください。解除には取得したときの世代を `release` に渡します。一致しないと元の実行枠が残ります。

`@open-base/core/work/routine/domain/services/work-statistics.service` の `WorkStatisticsService` の `count()` は、閲覧できる実績だけを受け取り、人による実行、AI、代理、不明を区別します。実行時点の区分と、必要な主体を引ける `accountOf` を渡します。集計前の訂正の解決と対象期間の絞り込みは実績を持つ側で行います。

### 権限の変更を事前に点検する

`@open-base/core/company/procedure/domain/services/company-permission-check.service` の `CompanyPermissionCheckService` に、同じ時点の部署、配下を含む対象者、役職、ロールと有効な任命を渡します。`targets` と `mandates` は起点の部署ごと、`roles` は検査で指定する ID ごとの対応表です。`hasPermission` は各人の権限が不明なら `null` を返します。`allows` は本人への付与を除いた組み合わせについて、実際の付与と同じ規則で可否を判定します。`current` と任意の `proposed` は、付与できるロールを承認なしで割り当てられるか判定します。判定は全て、渡す前にまとめて読んだ事実を使います。

`evaluate(check)` に識別子、版、開始・終了時刻、使用中かどうかと `PermissionExpectation` を指定します。期待値は承認を省略する設定、部署の非公開設定、権限の有無、管理者の最低人数、付与結果の5種類です。結果は一致、不一致、未確認、対象外を区別します。変更を止める条件、保存してよい情報、検査自体の実行権限は導入先で管理します。検査はロールや権限を変更しません。

`@open-base/core/company/procedure/domain/values/permission-check-summary.value` の `PermissionCheckSummaryValue` に規則と比較結果を渡します。`blocking` は変更で不一致が増えた停止対象の規則、`applied()` は変更を採用した場合の結果、`findings` は現在の不一致と未確認の件数を返します。古い版や期限を越えた検査は未確認です。

### 一斉通知の宛先を確定する

`@open-base/core/messaging/notification/interface/operations/broadcast-system-message` の `BroadcastSystemMessage` に一斉通知を許可した送信者の実行環境を渡します。`execute` に `audience`（`humans`、`agents`、`all`）、`title`、`body`、`idempotencyKey`、`readDirectory` を指定します。同じ送信者とキーでの再送は、初回の宛先を使います。

`readDirectory` では対象の人のアカウント ID の集合 `eligibleHumanIds`、有効なアカウントと所有者の一覧 `activeAccounts`（`id`、`kind`、`owner`）、保存時に同じ名簿を再確認する文 `guard` を返します。対象の人（`human`）と、その人が直接所有する AI（`ai`）に限ります。名簿が変わったら `broadcast_audience_changed` でバッチを止めてください。外への配送は導入先が担います。

### 案件の予定工数を比較する

`@open-base/core/delivery/project/domain/values/project-role-budget.value` の `ProjectRoleBudgetValue` に役割 `workType` ごとの予定分数 `plannedMinutes` を渡すと、`totalMinutes` で合計、`compare` で実績との差が分かります。新規入力には正の整数を使います。保存済みのゼロを読み戻すときだけ `source: "stored"` を使います。

### レポートの共有範囲を決める

`@open-base/core/collection/collection/domain/values/report-definition.value` の `ReportDefinitionValue` は、集計条件の所有者と版から、閲覧、編集、改訂の可否を判定します。同じ階層の `report-access.value` の `ReportAccessValue.scopeFor` に実行者の権限と在籍情報を渡し、項目の権限が足りなければ実行を断ります。本人だけに絞る場合は、集計前の検索にその条件を入れます。

### 受信したレポートを検査する

`@open-base/core/messaging/notification/domain/values/inbound-report-policy.value` の `InboundReportPolicyValue` に、受信するドメイン、アドレスの長さ、メールのバイト数、添付数と合計バイト数、件名の文字数の上限を渡す。`recipient` が返した封筒宛先は、受け取りを許可した登録簿と必ず照合する。`acceptsSize` で転送量を確かめてから MIME を復号し、`read` に渡す。本文と件名は表示用の文字列、HTML は本文の代わりに存在だけを返す。

PDF と CSV の添付に対象を絞り、未対応の添付も上限に数える。戻り値の `skipped` は保存しなかった数。形式の簡易検査で内容の安全性は保証できない。バイト列は元の領域を参照することがあるので、呼び出し側で書き換えずに扱う。送信者の認証や重複の検査、保存は呼び出す側で行う。

### 受注から入金までを照合する

`@open-base/core/sales/order/domain/values/order-progress.value` の `OrderProgressValue` は、同じ対象と基準日時で読んだ累計を通貨の最小単位で受け取る。`currency` は英大文字 3 文字、`taxBasis` は `exclusive`（税抜）か `inclusive`（税込）。対象や通貨、税の扱いが異なるときは分けて集計する。

| 累計              | 対象                                                       |
| ----------------- | ---------------------------------------------------------- |
| `orderedMinor`    | 顧客が確定した受注額。見積の承認や仕入先への発注は含めない |
| `recognizedMinor` | 計上済みの売上額                                           |
| `invoicedMinor`   | 請求した額。請求予定は含めない                             |
| `receivedMinor`   | 同じ対象に割り当てた入金額                                 |

`backlogMinor` は受注額から計上済みの売上額を、`uncollectedMinor` は請求額から入金額を引いた値。過入金などの負の残額をそのまま返す。未取得の累計には `null`、確認して金額がない場合は `0` を渡す。

標準の受注、売上、請求、入金の台帳は個別に採用できる。固有の台帳で管理する場合は、そこから承認と訂正を反映した累計を渡す。累計を保存し直す必要はない。見積の確定版、請求の明細、消込先の識別子や固有の項目は元の台帳で管理する。

### 請求の回数と案件の配分を決める

`@open-base/core/billing/billing/domain/values/installment-schedule.value` の `InstallmentScheduleValue` に `{ totalMinor: 100, count: 3, intervalMonths: 1, firstBillingOn: "2028-01-31", firstDueOn: null }` を渡すと、`installments` は 1 月末、2 月末、3 月末に 33、33、34 を請求する予定を返す。期日はそれぞれ翌月末。初回の期日を指定すれば、その日を起点にする。単発なら回数を 1、間隔を `null` にする。日付、回数、間隔、額が不正なら結果は `null`。

`@open-base/core/billing/revenue/domain/values/revenue-allocation.value` の `RevenueAllocationValue` には、値引き後の `line`（`amountMinor` と全数量 `quantity`）、今回の数量 `quantity`、切り捨て単位 `stepMinor`、同じ明細に対するほかの案件 `others`（数量 `quantity` と計上済みかを表す `isPosted`）を渡す。`amountMinor` が今回の計上額となる。正の数量、同じ通貨と税の扱い、同じ単位での計上を前提とし、取り消した案件を含めない。数量がそろい、ほかの全件を計上済みのときだけ、差額を今回に含める。

どちらも保存や送金は行わない。保存時には利用側で同じ明細の同時更新を検査する。

### 勤務先、所属と権限範囲の記録を調べる

`@open-base/core/company/revision/domain/values/company-structure-definition.value` の `CompanyStructureDefinitionValue.isType(type)` で対象か調べ、`forType(type)` で定義を得る。`definition.fields` に項目名と省略可否があり、`definition.accepts(attributes)` は定義に合う場合だけ `true` を返す。値を書き換えず、保存も行わない。実際の権限や決裁資格は利用側が確かめる。

権限範囲（`authority-scope`）は部署・法人・拠点・職場、地域、金額で項目が変わるため、共通の項目一覧は空になる。金額の上限は正の数、下限は0以上で、それぞれ `null` を指定できる。両方あるときは下限が上限以下ならよい。

保存先の条件に合わせる場合は `accepts` の第2引数に、部署IDの長さの上限 `unitIdLength`、名称などの先頭の NUL を認めない `rejectLeadingNul`、順位の整数の扱い `rank` を指定できる。順位の既定は `"safe-integer"` で、すでに大きな順位を扱う記録には `"integer"` を指定できる。これらはサーバーで決め、記録の内容から選ばない。

### 作業依頼の状態を判定する

既に作業依頼を独自に保存している場合は、`@open-base/core/work/task/domain/values/work-item-lifecycle.value` の `WorkItemLifecycleValue` だけを使える。書式を確かめた版を渡し、`isConsistent()` で履歴の整合性を調べる。

変更時は本人と権限、対象と版の一致、`canAdvanceAt(now)` を確かめ、`next(action, actor, recovery)` で次の状態か拒否理由を得る。確認した成果の ID と要約値が保存したものに合うかを `matchesResult` に、`submittedBy(actor)` の結果を `bySubmitter` に渡す。提出者と同じアカウントか同じ主体なら、保存した版からも承認を拒否する。

引き継ぎの申し出を許可した後、`handoverTo(toAccountId, recipient, requestedBy)` で宛先を照合する。宛先が無効なら `invalid`、通常の申し出なら `regular`、責任者に代わる申し出や引き継ぎのやり直しなら `recovery` を返す。復旧の許可、受取人の本人確認、監査、保存直前の版の再検査は呼び出し側が行う。

### 目標ごとの配点と得点を集計する

`@open-base/core/review/review/domain/values/review-weighting.value` の `ReviewWeightingValue` は、検査済みの区分と尺度を受け取ります。通常は各区分の目標を合計100にし、区分の重みを掛けます。`weight_mode: "overall"` の場合は、全体で合計100にして各目標の重みをそのまま使います。`requires_score: false` の区分は提出時の配点に含めますが、採点しません。

`goalError(goals, true)` が `null` で、点が尺度に含まれることを確かめます。`scoresByGoal(goals, assessments)` は採点対象の不足、重複、対象外の点があれば `null` を返します。そろった場合はその戻り値を `summarize(goals, scores)` に渡します。たとえば全体配点で、配点60の目標が4点、配点20が2点、残り20が記述のみなら、得点は (60×4 + 20×2) ÷ 80 で 3.5 点です。

### 原本と複製の照合を分ける

`@open-base/core/attachment/attachment/domain/services/attachment-integrity.service` の `AttachmentIntegrityService` を使う。`matchesRepresentation` は、同一の原本と確認した後で、保存時の圧縮方式、長さ、ダイジェストが同じかを調べる。`originalVerified` では、無変換（`identity`）の場合に限り、保存した内容全体の照合（`stored_verified`）を原本の証拠に使える。変換した場合は、元に戻して照合した日時を渡す。

`copyEvidence` には保存した内容のバイト数と SHA-256（小文字の 16 進表記）、複製先の情報を渡す。`check_generation` が返った場合だけ、期待する SHA-256 に対応した照合記録を読み、照合時の世代か記録なしの `null` を第 3 引数にして再び呼ぶ。照合記録は全体の検査後に限り作る。世代の識別子だけで内容の正しさを判断しない。

### 日次と週次のバックアップを点検する

`@open-base/core/audit/audit/domain/values/backup-policy.value` の `BackupPolicyValue` に固定の時差（分）、現地の午前 0 時から締切までの分数、週次の曜日（日曜を 0 とする）を指定する。夏時間で時差が変化する地域には使えない。`dueDates` は現在時刻をミリ秒で受け取り、現地の今日と直近の締切を過ぎた日次・週次の対象日を返す。

`capturedOn` で実際の取得時刻を対象日と照合する。`covers` には取得時点で必要だった対象の集合、その時点に存在した対象の集合、対象ごとのページ一覧を渡す。これで確認できるのは対象の網羅性まで。各ページの内容、ファイルの照合、実際の復元は別途検査する。

### 性能の計測項目を絞る

`@open-base/core/lib/performance-fields` の `PerformanceFieldsService` を使う。`span` は Cloudflare D1 の実行時間と読み書きした行数、または HTTP 通信の区分だけを返す。対象外は `null`。`browserMeasurements` は画面表示の指標 FCP、LCP、TTFB、CLS を数値と所定の単位に写す。

URL、SQL、リクエスト、任意の属性は移さない。元のイベントは送信用の値に展開しない。測定の頻度、送信先、時刻と相関用の識別子は利用側で管理し、処理名は事前に決めた候補に限定する。

### Worker の例外だけを報告する

`@open-base/core/lib/worker-error-reporting` の `WorkerErrorReporting` は、例外の報告に使う収集制限と呼び出し位置の抽出を提供する。`options` は Worker で要求の内容や利用者の情報を収集しないための設定を毎回作る。送信先と例外の分類は含めない。`frames` はファイル名・関数名・行・列・アプリ内かどうかだけを新しい値に写す。タグと例外文を含め、送信前に利用側でも出力を限定する。

`@open-base/core/lib/d1/find-database-failure-kind` の `findDatabaseFailureKind(error)` は、原因をたどり、接続断や制約違反などを決まった語で返す。データベースの失敗と分からなければ `null`、原因が未分類なら `unknown` になる。D1 の呼び出しだけを囲んでいる箇所では第 2 引数に `"d1"` を指定できる。問合せや入力値は区分に含まれない。書き込みの再実行が安全かは、操作ごとに別途判断する。

### 添付のバイト列を順に書き出す

`@open-base/core/lib/write-owned-bytes` の `writeOwnedBytes` は、読み取った順に書き込み、失敗した場合は理由を呼び出し側へ返す。バッファの切り離しに対応した環境では、バッファ全体を使う入力を書き込みの完了後に切り離す。入力元が同じバッファを再利用する場合や、出力先が完了後もバイト列を参照する場合には使えない。部分ビューの場合は残りを切り離さない。

## 配布物

配布物に含めるのは `dist`、`migrations`、`LICENSE`、`README.md` だけで、srcとテストは含めない。`vp pack` が `vite.config.ts` の `pack` の設定でsrcの構造のまま `dist` へJSと型定義を出す。`*.test.ts` と `*.test-support.ts` は出力しない。自己参照のimportはpackage名のまま残り、配布物の exports がdistの同じ経路へ解決する。

workspaceの中では `exports` がsrcを直接指すため、開発とテストでビルドは要らない。`pnpm pack` と `pnpm publish` は `prepack` で `vp pack` を実行し、`publishConfig.exports` に置き換えた package.json を配布物に入れる。`dist` はgitに入れない。

依存は次のように分ける。

- `drizzle-orm` と `zod` はpeerDependenciesにする。schemaの表、`toD1Statement` が受け取る問い合わせ、公開するzodのschemaは利用側の同じインスタンスと型で扱う必要があり、別の版が二重に入ると型と実行時の判定が食い違う。
- `jose` はcoreの内部でだけ使うためdependenciesにする。
- `@cloudflare/workers-types` は型の `D1Database` などにだけ使い、実行時には要らない。利用側は `wrangler types` で生成した型を使ってもよいため、optionalのpeerDependenciesにする。

配布物の検査は `pnpm --dir packages/core run check:package` で行い、`vp run check` にも含まれる。`pnpm pack` で作ったtarballを展開し、srcやテストが入っていないこと、migrationがあること、distの各ファイルのimportが相対参照、exports で解決できる自己参照、宣言した依存のいずれかであること、publintの指摘が無いことを確かめる。`vp pack --publint` は100文字を超える経路を含むtarballを正しく読めないため使わない。

## 別のアプリから使う

Core だけでは、認証の入口、運用ログ、不正アクセスの検知と通知、バックアップは用意されません。公開前に[導入先が用意するもの](../../.docs/adopter-responsibilities.md)を確認してください。

使用する版のソースで `pnpm --dir packages/core pack` を実行し、できた配布物を利用側に渡す。以下の `./core.tgz` は、そのファイルのパスに置き換える。公開レジストリへの登録やサーバーの配備は要らない。

```sh
pnpm add ./core.tgz drizzle-orm zod
pnpm add -D @cloudflare/workers-types typescript
```

TypeScript は `moduleResolution` を `Bundler` にし、実行環境の型を指定する。使うファイルを拡張子なしで直接参照する。次の例は検証済みの資格で動く機械の種別だけを判定する。DB への接続や権限の付与は行わない。

```ts
import { OperationPrincipalValue } from "@open-base/core/access/authorization/domain/values/operation-principal.value"

const principal = new OperationPrincipalValue({ machineKind: "agent" })
console.log(principal.kind) // autonomous_agent
```

### migrationを適用する

migrationの正本はpackageの `migrations` にある。番号順のSQLで、文は `--> statement-breakpoint` で区切る。`migrations/meta/_journal.json` が適用の順序を記録する。全体を使う場合は新規の専用DBに番号順にすべて適用する。既存のDBには一括適用しない。部品だけを使う場合は、参照する表、外部キー、ビュー、トリガーを併せて照合する。たとえば受注の取消は案件への割当を調べるため、受注の表だけでは保存できない。DBを使わない計算に移行は要らない。exports に `./migrations/*` と `./package.json` を置くため、スクリプトやテストは `@open-base/core/package.json` を解決してpackageの場所を求められる。

新しい専用DBにcoreの全移行を適用する場合は、wranglerの設定のDBにpackageの場所を指定し、`wrangler d1 migrations apply` で適用する。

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

wranglerはDBごとに一つの `migrations_dir` しか読まない。すべての移行を採用し、アプリが自分の表も持つ場合は、coreのSQLを名前と内容を変えずにアプリのmigrationの場所へ写し、アプリのmigrationは別の名前で同じ場所に置く。coreを更新したときは増えたSQLだけを写す。一つのファイルは一つのtransactionで当てる（wranglerはそうする）。外部キーの確認を終わりまで遅らせて表を作り直すSQLがあり、文ごとに確定すると途中で止まる。適用済みのSQLは書き換えない。

### 境界の部品を使う

公開の入口は境界ごとの経路で、`@open-base/core/<境界>/<集約>/<層>/...` は `src/contexts` の同じ経路のファイルを指す。境界と集約の一覧は[コードの分け方](../../.docs/contexts.md)にある。`lib` と `database` は `@open-base/core/lib/...` と `@open-base/core/database/...` で参照する。

- domainの値、schema、純粋な関数はそのまま呼べる。
- Application と Infrastructure は `@open-base/core/lib/database/execution-context` の `Context` を共有し、再定義しない。Infrastructure は `constructor(private readonly c: Context)` だけを使う。Application で追加の依存を受け取る場合だけ、同じファイルに非公開の `type Deps` を定義し、第2引数を `private readonly deps: Deps` にする。
- 共通の技術部品はリクエスト開始時に `c.var` に用意し、同じ実行環境を渡す。台帳の操作には認可済みの主体と監査を設定した `c.var.revisions` を使う。設定する項目は `lib/d1/revision-access` の `RevisionAccess` で、`withRevisionAccess` に渡す。
- 監査をどの表に残すかは、`audit` を渡す側が決める。業務は、対象の種類とID、版、操作の名前を一つのまとまりで渡し、返された文を書き込みと同じバッチに並べる。変更の前後（`before`、`after`）、補足（`metadata`）、理由の符号（`reasonCode`）、記録のID（`eventId`、対象が自分の行に持つとき）は、業務が要るときだけ渡す。版を持たない対象は `revision` を省く。渡されたものは必ず残す。Systemの監査に残すなら、`audit/audit` の `PrepareChangeAudit` が文にする。`audit` は書き込みと、監査を残すと決めた閲覧（添付の取り出し）のときだけ呼ばれるので、一緒に確定したいほかの文も返してよい。監査を残さない台帳（`target` が `null`）からは呼ばれない。
- 権限と在籍は、入口が先に確かめ、同じ条件を `guards` の文でも渡す。`guards` は読み書きと同じバッチに並び、条件が外れるとバッチごと止まる。D1の誤りは文しか持たないので、止める文は `SELECT CASE WHEN <条件> THEN 1 ELSE json_extract('{}', '<理由>') END` の形にし、理由の名前を誤りの文に残す。`batchGuard` の文は業務の検査と同じ誤り（`malformed JSON`）になり、理由を読めないので、利用側が作る `guards` には使わない。Coreが返す照合の文には、会社の資格の照合（`CompanyAuthoritySnapshotGuard`）のように理由の名前を持たないものがある。`c.var.revisions` の操作は、`guards` が止めた誤りをそのまま投げる。自分でバッチを組む Repository は、返す失敗の `cause` に残すことがある。利用側は、この二か所から理由を読む処理を一つ持つ。
- 会社の台帳、人事発令、人事変更の申請の保存も、この `guards` と `audit` を使う（`.docs/decisions/024-save-company-changes-with-actor-and-audit.md`）。主体を渡していない実行環境からは保存できない。`guards` が断った失敗には、ほかの保存の失敗と同じ符号が付くので、利用側は `cause` の理由を読んで403にするか、一度だけ実行し直して入口の確かめに断らせる。
- 添付も、この `guards` と `audit` を使う（`.docs/decisions/025-keep-attachments-in-their-own-tables.md`）。預ける、取り出す、保全する、消去する操作は、入口が権限を確かめて主体を渡す。業務の証拠として紐付ける `SystemAttachmentEvidence` は、返す文を業務の書き込みと同じバッチに並べる。紐付けた後は `ReadLinkedAttachment` で開く。Systemは業務の認可を知らないので、記録を読める人かと、版が指す添付かは、呼ぶ業務が確かめる（`.docs/decisions/039-return-linked-files-through-their-record.md`）。表は `system_attachments` と `system_attachment_preservations` の二つで、保全を使わなくても両方要る。承認した案件で消去する操作（`AttachmentErasureRequestAdapter` と `ExecuteAttachmentErasureAdapter`）を使うなら、案件と承認の表も要る。検査をしない配備は、`ATTACHMENT_SCAN_NOT_CONFIGURED` を `true` にして `StoreAttachment` の `storage.env` に渡す。
- 添付の本体は、預ける時も返す時も流れで渡す（`.docs/decisions/036-seal-attachments-in-chunks-and-stream-them.md`）。預ける流れは、要求の本体や `Blob` のようなバイトの流れに限り、大きさを先に渡す。返す流れは途中で失敗することがある。応答にする時は `FixedLengthStream` に通し、足りないことを受け取る側に伝える。どちらもWorkersだけが持つ部品（`FixedLengthStream`、`DigestStream`、`readAtLeast`）を使うので、Nodeで動かす試験には代わりを足す。
- 添付の掃除は `PurgeUnlinkedAttachments`、本体の照合は `ReconcileAttachments` を定期に呼ぶ。照合は欠損と次の位置を返すだけなので、位置を覚えることと知らせることは利用側が書く。
- 作業の依頼（`work/task`）は、入口が確かめた操作する人を `SystemWorkAuthorization` で受け取る。直前の本人確認を求めるかは入口が決め、`isReauthenticated` で渡す。求めない入口は常に `true` を渡し、版の再認証の印（`stepUpGrantId`）は `null` のままでよい。担当者と引き継ぎ先（`recipient`）も入口が読み、エージェントを担当者にできるかを決める。`audit` に渡る `eventId` は版の `audit_event_id` にも残るので、同じIDで監査を残す。
- 評価（`review/review`）は、入口が確かめた操作する人を `ReviewSession` で受け取る。`permissions` には、`review/review` の `permissions.ts` の名前で、その人が今持つ権限を渡す。操作の権限（`review:manage`、`review:write`、`review:decide`）は入口が確かめ、シートを読む権限（`review:read` と `review:read:all`）は評価が確かめる。版の履歴には、`c.var.revisions.access` の `requestId` が残る。
- `createContext` には、Workerの束縛（`env.DB`）か、`withSession` が返すsessionを渡す。Coreが使う操作は `prepare` と `batch` だけにしてある（`lib/d1/d1-connection` の `D1Connection`）。利用側の問い合わせがsessionを使うなら、同じsessionを渡す。別の接続で書いた変更は、そのsessionの次の読み取りに見えないことがある。
- 別の境界へは、その `interface` が公開する操作を使う。
- 書込みは各所有者が返す文を一つの `db.batch` に並べて原子的に実行する。`BatchStatement` で返る文（通知と承認）は、D1のバッチに並べる前に `toD1Statement` で変える。止まった理由は `isAbortedByGuard(error, "<理由>")` で見分ける。この形にした訳は `.docs/decisions/005-drizzle-built-d1-statements.md` にある。

### 承認を業務の書込みと一緒に保存する

承認の操作は、案件を読み、変化を文にし、業務の文と同じバッチで保存する、の三つに分かれる。部品は `contexts/approval/workflow` の `interface` にある。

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
- 読んだ後に案件が変わっていれば `workflow_case_changed`、案件を始める手続きの版が替わっていれば `workflow_procedure_changed`、判断する人、候補、許可を受ける人、許可を使う人が今は有効でなければ `workflow_account_unavailable`、代理の委任が切れていれば `workflow_delegation_ended` の理由でバッチが止まる。`SaveWorkflowCase` は、どれもその符号の `ConflictError` で返す。読むところから一度やり直せば、同時に届いた判断も数えられる。
- 誰が判断できるか、次の段階の候補は誰かは、呼ぶ業務が決めて渡す。段階を閉じる条件、次を開く条件、状態の移り方は `WorkflowCaseEntity` だけが決める。

判断の委任は、`CreateDelegation` で作り、`RevokeDelegation` で取り消し、`ListDelegations` で読む。`CreateDelegation` は、効く手続きを `procedureKey`（限らなければ `null`）に、効く案件の対象と版を `subject` に受け取る。`subject` は省ける。このリポジトリのAPIは手続きと期間だけで限り、`subject` を渡さない。一つの記録の判断だけを任せたい利用側が、案件を始めたときと同じ `subject` を渡す。両方を渡した委任は、どちらにも合う判断だけに効く。

### MCP Events を配備する

`@open-base/core/messaging/notification/interface/operations/mcp-event-service` の
`McpEventService` を認証済みの HTTP MCP 入口と定期実行に組み込む。配備側から
公開 HTTPS の許可 origin、暗号化鍵一覧、許可先限定の transport、現在の認証を照合する操作、イベントの定義を渡す。
`handle` でイベントの JSON-RPC メソッドを扱い、通常の initialize の結果に
`advertise` で能力を加える。配備側の定期実行で `dispatch` を呼び、停止時は
配信を中止できるようにする。任意の URL を送信先に許可しない。

`@open-base/core/work/task/interface/queries/task-mcp-event-source` の
`TaskMcpEventSource` は担当者・責任者本人宛ての確定タスクのイベント源を返す。
イベント名と役割は導入先で定義する。マイグレーションを適用してから機能を有効にする。
