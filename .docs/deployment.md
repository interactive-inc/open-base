# 業務の設定と新版の公開

Open Base はライブラリとして公開する。Web と CLI は組み合わせて動かせる実装例であり、公開時にサーバーを配備したり、利用者のデータベースを変更したりしない。

## 業務を有効にする

ローカルでは `apps/web/.env`、配備先では Worker の環境変数に設定します。設定を変更したら、ローカルではサーバーを再起動します。

- タスク管理は常に使えます。ほかの業務は、挙げるまで無効です。
- 業務は `ENABLED_OPT_IN_APPS` に機能キーをカンマ区切りで指定します。前提となる機能のキーも含めます。たとえば、受注には見積が、見積には商談が必要です。
- 機能を有効にしても操作権限は付きません。利用者には操作する業務と参照先の両方で必要な権限を付けます。
- `all` は、漏れたら取り消せない記録を持つ業務を除く全てを有効にします。除かれるのは、安全衛生（`health`、`committee`、`accident`）、給与の結果（`payroll`）、自社の口座（`cash`）、取引先の口座（`bank-account`）、取引前の確認（`screening`）、通報（`whistleblowing`）です。使うときは `all,health` のように名前を並べます。

[[features/index|各機能の仕様]]の冒頭に、機能キー（`feature_key`）、権限（`permissions`）、設定項目（`settings`）があります。キーの登録先は `apps/web/src/api/http/features/feature-route-registry.ts`、前提の組み合わせは同じディレクトリの `feature-prerequisites.ts` です。

### 社内図書の貸出台帳を作る

```dotenv
ENABLED_OPT_IN_APPS=collection
```

在籍中の従業員に結び付いたアカウントで、[[features/app/connected-apps#図書貸出の操作例|蔵書の登録、貸出、返却]]を行えます。

### 取引先と商品を案件に結び付ける

```dotenv
ENABLED_OPT_IN_APPS=organization,counterparty,offering,project
```

この例では社外の組織を取引先として登録します。個人を取引先にする場合は `person` と、その人物を参照する権限が必要です。[[features/work/client-project|案件]]は既定でローカルの台帳を参照します。工程や作業報告も扱う場合は `plan` を追加します。

### 見積から受注を経て案件に引き渡す

```dotenv
ENABLED_OPT_IN_APPS=organization,counterparty,offering,opportunity,quotation,order,project
```

[[features/commerce/orders|受注の確定]]に使う承認手続きを `SALES_QUOTATION_PROCEDURE` に指定します。この設定だけは、手続きが扱う通貨まで `key@revision:JPY` の形で書きます。通貨が無いか見積と違えば、受注を `order_approval_invalid` で断ります。値引きも単価の引き下げもない見積を承認なしで受注する会社だけ、`ORDER_APPROVAL_WAIVED_AT_LIST_PRICE=true` を設定します。活動履歴には `activity`、営業目標と予測には `target` を追加します。

### 会計業務を組み合わせる

- `tax` と `journal` はそれぞれ単独で有効にできます。仕訳に税区分を付けるには `tax`、仕訳に取引先を付ける場合や取引先の登録情報を保存する場合には `counterparty` も必要です。
- 請求と入金には `invoice,counterparty,tax`、経費精算には `expense,tax` を指定します。
- 請求の予定の `billing` と売上の計上の `revenue` には、どちらも `counterparty` が必要です。請求書から予定を更新する場合は `invoice` と `billing` を併用し、予定の参照・変更権限も付けます。
- 支払依頼の `payment-request` は単独で有効にできます。取引先、口座、購買を指す依頼には、それぞれ `counterparty`、`bank-account`、`purchase` も必要です。
- 案件と商品の採算の `profitability` には `project` が必要です。受注、購買、経費、在庫、売上の計上、仕訳のうち使っている業務の記録だけを足すので、残りの機能は後から有効にできます。商品の粗利を読むには `offering` も必要です。
- 給与の結果の `payroll` は単独で有効にできます。給与を計算する仕組みは別に用意します。
- 予算管理の `budget` と固定資産の `fixed-asset` には、どちらも `journal` が必要です。

## 承認と運用の設定

- DB の大きさが `DATABASE_SIZE_WARNING_BYTES`（既定は80億バイト）に達すると、毎時の定期起動が[[features/system/observability|運用監視]]に警告を残します。D1 の無料プランでは上限の500MBに合わせて小さくします。
- 閲覧の統制を記録する下限は `OPERATION_READ_AUDIT_FROM` で指定できます。未指定では業務ごとの監査に従います。当時の技術権限の点検が必要な場合だけ `RECORD_OPERATION_AUTHORITY=true` を指定します。
- 自律実行の書き込みを限定するには[[features/system/ai-authority|機械資格ごとの設定]]に従い `AUTONOMOUS_WRITE_SCOPES` を指定します。本人の代理には `DELEGATED_WRITE_SCOPES` を使います。未設定と空配列で動作が異なります。
- [[features/system/risk-levels|重大な変更の独立保管]]には添付用と分けた R2 の `OPERATION_INTENT_ARCHIVE` を使います。必須の場合は `REQUIRE_OPERATION_INTENT=true` も指定します。
- [[features/commerce/contracts|契約]]の承認を求める場合は `CONTRACT_APPROVAL_PROCEDURE` に手続きのキーと版を `key@revision` の形で指定します。

### 人事と勤怠

- 採用時の内定には `RECRUITMENT_OFFER_PROCEDURE` で承認手続きを指定します。応募書類を受け付ける場合は、消去の承認手続き `RECRUITMENT_ERASURE_PROCEDURE` も先に設定します。
- 勤務日の基準は `COMPANY_TIME_ZONE` です。勤務の締めと訂正には `SHIFT_APPROVAL_PROCEDURE`、残業申請と開始済みの勤務予定の変更・取消には `SCHEDULE_APPROVAL_PROCEDURE` を使います。
- 健康情報の担当者の指定には `HEALTH_DESIGNATION_APPROVAL_PROCEDURE` を使います。個人情報の請求に基づき保存期間を過ぎた健康記録を消去するときは、別に `HEALTH_ERASURE_PROCEDURE` を設定します。[本人確認、保全と承認の条件](features/compliance/privacy-requests.md)を確認してください。

### 取引と会計

- 与信限度額の承認には `CREDIT_LIMIT_APPROVAL_PROCEDURE`、購買と外注の発注には `PURCHASE_REQUEST_PROCEDURE` を使います。仕入先との契約の総額または周期の額まで累計で承認を省く会社だけ、`PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT=true` を設定します。
- 購買の検収と支払から仕訳案を作る会社は `PURCHASE_JOURNAL_ACCOUNTS` に科目を `expense=600,inventory=150,payable=200,cash=100` の形で指定します。指定しなければ仕訳案は作りません。仕入税額を仮払消費税に分ける（税抜経理の）会社は、ここと `EXPENSE_JOURNAL_ACCOUNTS` に `tax=180` を足します。
- 仕訳の計上と締めには `JOURNAL_APPROVAL_PROCEDURE`、予算の確定には `BUDGET_APPROVAL_PROCEDURE` を使います。
- 固定資産の登録・訂正・除却・売却には `FIXED_ASSET_APPROVAL_PROCEDURE` を使います。承認が必要な取得価額の基準は `FIXED_ASSET_APPROVAL_THRESHOLD_YEN`、償却・除却の仕訳案に使う科目は `FIXED_ASSET_JOURNAL_ACCOUNTS` で指定します。
- 売上の月別計上で仕訳案を作る場合は `REVENUE_JOURNAL_ACCOUNTS` に `offset=130,revenue=400` の形で相手科目と売上科目を指定します。交付時の自動起票と併用すると売上が重複するため、両方の科目設定を同時には使えません。
- 請求書の交付と取消には `INVOICE_APPROVAL_PROCEDURE`、仕訳案の科目には `INVOICE_JOURNAL_ACCOUNTS` を使います。
- 支払依頼の承認と取消には `PAYMENT_REQUEST_APPROVAL_PROCEDURE` を使います。
- 経費の承認と取消には `EXPENSE_APPROVAL_PROCEDURE`、仕訳案の科目には `EXPENSE_JOURNAL_ACCOUNTS` を使います。未登録の相手からの仕入れの上限を集計する年または事業年度の初日は `EXPENSE_TAX_PERIOD_START`、課税期間の月数は `EXPENSE_TAX_PERIOD_MONTHS`（省略時は12、通年短縮は1か3）で指定します。

### 問い合わせと社内手続き

- 問い合わせの保存日数は `INQUIRY_RETENTION_DAYS` で指定します。カスタマーハラスメントの事案を引き継ぐロールは `INQUIRY_HARASSMENT_ROLE` に指定し、`inquiry:escalated:read` を付けます。
- 個人情報の請求を拒否する場合や、一部だけに応じる場合の承認には `PRIVACY_REQUEST_APPROVAL_PROCEDURE` を使います。
- 事故の通知期限に GDPR の 72 時間も表示する配備では `INCIDENT_GDPR_APPLIES=true` にします。
- [[features/compliance/whistleblowing|通報と相談]]の担当者の指定と解除には `WHISTLEBLOWING_DESIGNATION_APPROVAL_PROCEDURE` を使います。集計で件数を伏せる下限は `WHISTLEBLOWING_SUMMARY_MINIMUM_COUNT` で、既定は 5 件です。匿名の受け付けを始める前に、配備先のログと Cloudflare Access の扱いを決めてください。
- 規程と労使協定の版の確定には `REGULATION_APPROVAL_PROCEDURE` を使います。株券発行会社で株券番号を記録する場合は `SHAREHOLDER_CERTIFICATES_ISSUED=true` を設定します。

## 導入先でサーバーを動かす場合

公開前に[[adopter-responsibilities|導入先が用意するもの]]の担当者と方法を決めます。

以下は導入先が Web も使う場合の例です。Core の一部を組み込むだけなら、その部品に必要な設定と保存先を確認してください。

### Worker とデータベース

1. Git 管理外の `apps/web/wrangler.jsonc` に配備先を定義します。`apps/web/wrangler.local.json` の `main`、互換設定、定期起動の設定を参照し、開発用の設定は配備しません。
2. 配備先専用の D1、添付用の R2 バケット、`API_RATE_LIMITER`、保護対象ホストを設定します。D1 の `migrations_dir` は `../../packages/core/migrations` です。既定の公開ホストとプレビュー URL は無効にします。
3. `API_ORIGIN`、`CORS_ORIGIN`、`COMPANY_TIME_ZONE`、`ACCESS_ISSUER`、`ACCESS_AUDIENCE` と[[setup|サインイン方式]]を設定します。配備先では `ACCESS_MODE=local` を使いません。
4. `BETTER_AUTH_SECRET` には 32 文字以上のランダムな値を使います。`JWT_SECRET`、`AUDIT_HMAC_SECRET`、認証方式や添付、利用する業務に応じた鍵とともに、配備先の秘密値に保存します。

### リモート MCP

[[features/system/connection-profiles|接続方式]]は `CONNECTION_PROFILE` で選びます。どの方式でも POST ごとに利用者の Bearer トークンが必要です。

- `access`（既定）は `/api` と `/mcp` を Cloudflare Access で保護します。
- `both` は通常の入口に加え、`/connector` に完全一致する要求だけを専用の認証で受け付けます。
- `connector` は専用の MCP だけを公開します。CLI、初期設定、承認画面も使えなくなるため、初期設定を先に済ませてください。人が承認する運用には通常の入口も必要です。

ツールの一覧は、どのアカウントにも同じものを返します。権限が無いツールは、呼び出したときに拒否します。一覧から消えるのは、`ENABLED_OPT_IN_APPS` に挙げていない機能のツールだけです。

### マイグレーションと配備

Web の構成を丸ごと試す場合は空の専用 DB に全移行を順に適用します。既存のアプリに部品を組み込むときは一括適用しません。[[decisions/045-sql-dependencies|保存先の依存]]を確認し、選んだ構成だけで読み書きと競合時の拒否を試してください。機能を無効にしても表は消えません。

`vp run build` はローカルで型と Worker を生成します。リモート DB の変更と Worker の配備は別の操作です。承認された環境で、DB の適用履歴を照合してから順に実行します。

```sh
pnpm --dir apps/web run db:migrate
pnpm --dir apps/web run deploy
```

### 復旧演習

更新前にデータと添付の控えを確保する。導入先が隔離環境に復元し、[復旧検証](recovery.md)で停止済みのアカウント、失効した権限、破棄した鍵と台帳の整合性を確認する。更新後は[業務の受入条件](operational-acceptance.md)に沿って、有効にした業務の引き継ぎと操作権限を確かめる。

## リリース

`main` に変更を入れるたびに `CHANGELOG.md` の「未リリース」に追記します。`release` ブランチは最後に公開した版を示します。公開の手順にビルド先への配備や DB 移行を含めません。直接コミットせず、タグへの早送りだけで進めます。

- タグはリリース日の `vYYYY.MM.DD` です。同日中の 2 回目から末尾に `.2`、`.3` と連番を付けます。
- `packages/core/package.json` の `version` は日付順に並ぶ SemVer の `YYYY.MMDD.N` です。月日の先頭のゼロを除き、初回は `N` を 0 にします。たとえば `v2026.11.05` は `2026.1105.0`、`v2026.11.05.2` は `2026.1105.2` です。

1. 「未リリース」の内容を新しい版と日付の見出しに移し、Core の `version` を更新します。
2. `chore(release): vYYYY.MM.DD` としてコミットし、注釈付きタグを付けます。
3. `main` とタグを push し、`release` をタグまで早送りします。
4. 該当する版の変更履歴をファイルに保存し、GitHub Release の本文に使います。

```sh
git tag -a vYYYY.MM.DD -m vYYYY.MM.DD
git push origin main vYYYY.MM.DD
git push origin 'vYYYY.MM.DD^{commit}:refs/heads/release'
gh release create vYYYY.MM.DD --title vYYYY.MM.DD --notes-file notes.md
```
