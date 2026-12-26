# Open Base

Open Baseは、会社の従業員や組織を共通の台帳で管理し、必要な業務を組み合わせてMCPから操作できるオープンソースのTypeScriptモノレポです。たとえば、見積の提出と承認を経て受注を記録し、合意した明細を複数の案件に割り当てられます。現場で定義するアプリからも従業員を参照できます。

会社固有のサービスや社内インフラには依存しません。業務contextはCompanyとSystemを利用し、共通基盤から業務contextへは依存しません。

## 構成

- `packages/core` に各contextの業務ルール、操作、Drizzleのスキーマと永続化処理、D1のmigrationをまとめています。npmで配布でき、別のWorkersのアプリからも使えます。使い方は `packages/core/README.md` にあります。
- `apps/web` はHonoでHTTP API、リモートMCP、認証と人の判断に限ったページを提供します。
- `system`、`company`、`talent`、`attendance`、`external`、`catalog`、`goal`、`marketing`、`commerce`、`work`、`asset`、`accounting`、`support`、`compliance`、`governance`、`safety`、`knowledge`、`app` は分類です。例えば従業員台帳のルールは `packages/core/src/contexts/company/workforce/domain`、評価のルールは `packages/core/src/contexts/talent/review/domain` にあります。HTTPの入口は `apps/web/src/routes` に置きます。
- `apps/cli` はサインイン、初期化、アカウントと従業員の管理をするコマンドです。ほかの業務はAPIかMCPを使います。Webのルート型を利用します。

## 機能を選ぶ

[分類と業務の境界](.docs/contexts.md)に各機能の担当と開発計画があります。`packages/core/src/contexts` に業務モデル、`database` に物理スキーマと共有するSQL、`lib` に共通技術部品を置きます。

新規環境では `packages/core/migrations` のマイグレーションを番号順にすべて適用します。Webの `ENABLED_OPT_IN_APPS` に利用する機能キーをカンマ区切りで指定します。機能キーは業務のcontextの名前です。記録の作成に別のcontextが欠かせない機能は、前提の機能も有効にしないと無効のままです。`affiliation` は `person` と `organization`、`contact` は `person`、`organization`、`affiliation`、`bank-account` と `credit-limit` は `counterparty`、`quotation` は `opportunity`、`order` は `quotation`、`contract`、`purchase`、`billing`、`revenue` は `counterparty`、`invoice` は `counterparty` と `tax`、`expense` は `tax`、`budget` と `fixed-asset` は `journal`、`booking` は `equipment` が前提です。`tax` は単独で有効にでき、取引先の登録情報を保存するときだけ `counterparty` も要ります。`journal` も単独で有効にでき、消費税の区分を付けた仕訳には `tax`、取引先を付けた仕訳には `counterparty` も要ります。`payment-request` も単独で有効にでき、取引先、口座、購買を指す依頼には `counterparty`、`bank-account`、`purchase` も要ります。機能の有効化と利用者への権限付与は別々です。取引先を登録するには、主体にする `organization` か `person` も有効にし、その参照の権限を付けます。

| 業務                                                                      | 機能キー                                           | 主な操作                                                                         |
| ------------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------- |
| [目標と評価](.docs/features/talent/performance-review.md)                 | 標準有効                                           | 目標、実績、自己評価と上長評価                                                   |
| [人材育成](.docs/features/talent/skills-and-training.md)                  | `development`、`meeting`、`survey`                 | スキル、資格、研修、1対1の面談、記名アンケート                                   |
| [ピアボーナス](.docs/features/talent/recognition.md)                      | `recognition`                                      | 月100ポイントまでの付与と取消                                                    |
| [採用](.docs/features/talent/recruitment.md)                              | `recruitment`                                      | 求人と労働条件、選考と評価、内定、引き渡し、消去                                 |
| [勤怠と休暇](.docs/features/attendance/attendance-shifts.md)              | `shift`、`schedule`、`leave`                       | 出退勤と休憩、訂正と締め、勤務予定、残業申請、休暇                               |
| [取引先と商品](.docs/features/external/customers.md)                      | `counterparty`、`offering`                         | 組織か人物を主体にした取引先、商品・サービス、提供期間と価格                     |
| [取引先の口座](.docs/features/external/bank-accounts.md)                  | `bank-account`                                     | 振込先の番号と名義、変えた理由と前の番号                                         |
| [与信の限度額](.docs/features/external/credit-limits.md)                  | `credit-limit`                                     | 掛けで売る額の申請と本人以外の承認、見直す日、ある日に効く額                     |
| [取引前の確認](.docs/features/external/screenings.md)                     | `screening`                                        | 相手を確かめる依頼と結果、いつまで有効か、確認が済んでいるかの真偽               |
| [社外の組織と人物](.docs/features/external/external-organizations.md)     | `organization`、`person`、`affiliation`、`contact` | 社外の組織と部署の木、組織図、人物、所属と決裁の役割、連絡先と宣伝のメールの同意 |
| [リード](.docs/features/marketing/leads.md)                               | `lead`                                             | 取引の前の相手、担当と状態、重複の印、電話と宣伝の拒否、取引開始                 |
| [キャンペーン](.docs/features/marketing/campaigns.md)                     | `campaign`                                         | 声掛けの企画、手段と期間、相手の名簿と進み具合                                   |
| [営業](.docs/features/commerce/sales-pipeline.md)                         | `opportunity`、`quotation`、`order`                | 会社が決める段階と商談、見積、受注と取消                                         |
| [活動](.docs/features/commerce/activities.md)                             | `activity`                                         | 電話、メール、打合せ、訪問の予定と記録、電話の結果                               |
| [契約](.docs/features/commerce/contracts.md)                              | `contract`                                         | 契約の版、変更・更新・解約、期限の近い契約、原本                                 |
| [署名の記録](.docs/features/commerce/signatures.md)                       | `signature`                                        | 書類の宛先と送付、署名した日、返ってきた書類、署名が済んでいるかの真偽           |
| [購買と外注](.docs/features/commerce/purchasing.md)                       | `purchase`                                         | 依頼と承認、発注の明示事項、受領と検収、支払期日                                 |
| [営業目標と予測](.docs/features/commerce/sales-targets.md)                | `target`                                           | 期間の目標、見込みと実績の見通し、見込みの写し                                   |
| [案件と工数](.docs/features/work/client-project.md)                       | `project`                                          | 案件の引き受け、受注明細の分割、時間予実                                         |
| [工程と依存](.docs/features/work/project-plans.md)                        | `plan`                                             | 工程と節目、依存と遅れの影響、当初の予定、日々の作業報告                         |
| [問い合わせと対応履歴](.docs/features/support/inquiries.md)               | `inquiry`                                          | 受付と状態、担当者、追記だけの経過、ハラスメントの事案、本人単位の書き出しと消去 |
| [個人情報の請求と提供記録](.docs/features/compliance/privacy-requests.md) | `privacy`                                          | 請求と本人確認、承認を経た拒否、開示の参照、消去の引き渡し、提供の記録           |
| [事故と漏えいの記録](.docs/features/compliance/incidents.md)              | `incident`                                         | 事故の版、追記だけの経過、報告の要否の判定、発見からの期限、報告と通知の記録     |
| [通報と相談の窓口](.docs/features/compliance/whistleblowing.md)           | `whistleblowing`                                   | 匿名の受け付けと確認の番号、受諾した担当者だけの閲覧、別の通報の監査、指定と周知 |
| [タスク管理](.docs/features/work/tasks.md)                                | 標準有効                                           | 依頼、受領、引き継ぎ、成果の提出と差し戻し                                       |
| [業務実行](.docs/features/work/work-execution.md)                         | `routine`                                          | 手順の版管理と実行記録                                                           |
| [仕訳と帳簿](.docs/features/accounting/journals.md)                       | `journal`                                          | 勘定科目、仕訳の承認と計上、元帳と試算表、月と年度の締め                         |
| [予算と実績](.docs/features/accounting/budgets.md)                        | `budget`                                           | 年度と月の予算の版、承認を受けた確定と補正、締めた月の予実                       |
| [固定資産と償却](.docs/features/accounting/fixed-assets.md)               | `fixed-asset`                                      | 資産の台帳、期間の償却と仕訳の下書き、除却と売却、申告の材料                     |
| [請求の予定](.docs/features/accounting/billing-plans.md)                  | `billing`                                          | 分けて請求する日と額、請求済みと請求書の番号、割り振っていない残り               |
| [売上の計上](.docs/features/accounting/revenue-schedules.md)              | `revenue`                                          | 月ごとの売上の予定と計上、割り振っていない残り、二重の計上の防止、月の合計       |
| [請求と入金](.docs/features/accounting/invoicing.md)                      | `invoice`                                          | 適格請求書の交付と取消、返還の請求書、入金の消し込み、売掛金                     |
| [支払依頼](.docs/features/accounting/payment-requests.md)                 | `payment-request`                                  | 届いた請求書を払う承認と取り消し、証憑、購買の二重払いの防止                     |
| [経費精算](.docs/features/accounting/expenses.md)                         | `expense`                                          | 証憑付きの申請、本人以外の承認、取消、払い戻しの記録、検索                       |
| [消費税](.docs/features/accounting/consumption-tax.md)                    | `tax`                                              | 税率と経過措置の規則の版、請求書の税額、控除の割合、登録番号                     |
| [規程と労使協定](.docs/features/governance/regulations.md)                | `regulation`                                       | 版と承認を受けた確定、周知と届出と意見聴取の記録、確認、有効な版                 |
| [株主名簿](.docs/features/governance/shareholder-register.md)             | `shareholder`                                      | 株式の種類と発行済みの総数、記載、異動、ある日の名簿、閲覧と謄写の請求           |
| [株主総会と取締役会](.docs/features/governance/corporate-meetings.md)     | `resolution`                                       | 会議と議題の決議、議事録の確定と署名、決議の省略の同意、閲覧と謄写の請求         |
| [会社目標と指標](.docs/features/goal/company-goals.md)                    | `objective`                                        | 期間の目標、指標の版と目標値、根拠付きの実績値、閲覧の範囲                       |
| [備品と施設](.docs/features/asset/assets.md)                              | `equipment`、`booking`                             | 貸与、棚卸し、修理、廃棄、施設予約                                               |
| [ソフトウェアの契約と割当](.docs/features/asset/licenses.md)              | `license`                                          | 席数、更新日、従業員への割当と回収、在籍しない人の割当                           |
| [知識管理](.docs/features/knowledge/knowledge.md)                         | `document`                                         | 文書、議事録、出典付き要約と照合                                                 |
| [記録に付けるファイル](.docs/features/knowledge/files.md)                 | `file`                                             | 商談や取引先などに付けるファイルの版、差し替え、付け先                           |
| [社内告知](.docs/features/knowledge/announcements.md)                     | `announcement`                                     | 対象者を固定した告知、確認の記録、未確認の人への通知                             |
| [現場アプリ](.docs/features/app/connected-apps.md)                        | `collection`                                       | 項目定義、従業員参照、レコード検索と訂正                                         |

取引先・商品から案件を登録する例は `ENABLED_OPT_IN_APPS=counterparty,organization,offering,project` です。案件の参照先は既定でローカル台帳です。[外部台帳の設定と制約](.docs/features/work/client-project.md)も確認できます。営業から引き渡す場合は `opportunity,activity,quotation,order` も追加し、受注確定に使う承認手続きを `SALES_QUOTATION_PROCEDURE` で指定します。値引きも単価の引き下げも無い見積を承認なしで受注してよい会社だけ、`ORDER_APPROVAL_WAIVED_AT_LIST_PRICE=true` を指定します。営業目標と予測の `target` は、前提の `opportunity` が無効なら無効になります。工程と依存の `plan` は、前提の `project` が無効なら無効になります。与信の限度額では、承認に使う手続きを `CREDIT_LIMIT_APPROVAL_PROCEDURE` で指定します。購買と外注では、発注に使う承認手続きを `PURCHASE_REQUEST_PROCEDURE` で指定します。仕入先との契約で決めた額の中の依頼を承認なしで発注してよい会社だけ、`PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT=true` を指定します。採用では、内定に使う承認手続きを `RECRUITMENT_OFFER_PROCEDURE` で指定します。仕訳と帳簿では、計上と締めに使う承認手続きを `JOURNAL_APPROVAL_PROCEDURE` で指定します。予算と実績では、予算の確定に使う承認手続きを `BUDGET_APPROVAL_PROCEDURE` で指定します。固定資産と償却では、登録、訂正、除却と売却に使う承認手続きを `FIXED_ASSET_APPROVAL_PROCEDURE` で、承認を求める取得価額の基準を `FIXED_ASSET_APPROVAL_THRESHOLD_YEN` で、償却と除却の仕訳の下書きに使う科目を `FIXED_ASSET_JOURNAL_ACCOUNTS` で指定します。規程と労使協定では、版の確定に使う承認手続きを `REGULATION_APPROVAL_PROCEDURE` で指定します。問い合わせと対応履歴では、内容を消去できるまでの保存期間の日数を `INQUIRY_RETENTION_DAYS` で、カスタマーハラスメントの事案の引き上げ先のロールのキーを `INQUIRY_HARASSMENT_ROLE` で指定します。個人情報の請求と提供記録では、請求を断るか一部だけ応じるときの承認手続きを `PRIVACY_REQUEST_APPROVAL_PROCEDURE` で指定します。引き上げ先のロールには `inquiry:escalated:read` を付けます。事故と漏えいの記録では、GDPRが適用される配備だけ `INCIDENT_GDPR_APPLIES=true` で72時間の通知の期限も示します。通報と相談の窓口では、担当者の指定と解除を判断する承認手続きを `WHISTLEBLOWING_DESIGNATION_APPROVAL_PROCEDURE` で指定します。運用の実績の概要の集計で件数を伏せる下限は `WHISTLEBLOWING_SUMMARY_MINIMUM_COUNT`（既定は5）で変えられます。受け付けの経路は認証を求めないので、配備の基盤のログとCloudflare Accessの扱いを[機能の文書](.docs/features/compliance/whistleblowing.md)の「残る危険と導入先が扱うこと」に沿って決めてください。株主名簿では、株券発行会社だけ `SHAREHOLDER_CERTIFICATES_ISSUED=true` で株券の番号を記録します。請求と入金では、交付と取消に使う承認手続きを `INVOICE_APPROVAL_PROCEDURE` で、仕訳の下書きに使う科目を `INVOICE_JOURNAL_ACCOUNTS` で指定します。支払依頼では、承認と取り消しに使う承認手続きを `PAYMENT_REQUEST_APPROVAL_PROCEDURE` で指定します。経費精算では、承認と取消に使う承認手続きを `EXPENSE_APPROVAL_PROCEDURE` で、仕訳の下書きに使う科目を `EXPENSE_JOURNAL_ACCOUNTS` で、登録の無い相手からの仕入の上限を数える課税期間の初日を `EXPENSE_TAX_PERIOD_START` で指定します。

勤務日の判定には `COMPANY_TIME_ZONE` を使います。勤務の締め・訂正と残業申請の承認反映にはそれぞれ `SHIFT_APPROVAL_PROCEDURE` と `SCHEDULE_APPROVAL_PROCEDURE` を設定してください。個別の権限、申請書式、履歴の扱いは各業務のリンク先に記載しています。

### HTTPクライアントの移行

分類整理前のURLを直接呼ぶ場合は、以下の接頭辞を変更してください。保存済みのIDと版は変わりません。機能キー、権限キー、MCPツール名もcontextの名前へ改めました。対応は[変更履歴](CHANGELOG.md)にあります。

| 旧URL                       | 現在のURL                      | 機能キー       |
| --------------------------- | ------------------------------ | -------------- |
| `/api/company/reviews`      | `/api/talent/reviews`          | `review`       |
| `/api/sales/customers`      | `/api/external/counterparties` | `counterparty` |
| `/api/party/counterparties` | `/api/external/counterparties` | `counterparty` |
| `/api/party/contacts`       | `/api/external/contacts`       | `contact`      |
| `/api/sales/offerings`      | `/api/catalog/offerings`       | `offering`     |
| `/api/operations/apps`      | `/api/app/collections`         | `collection`   |

## ローカル開発

Node.js 24.12 以上、vp、portlessを用意し、次を実行します。依存管理にはpnpmを使います。

```sh
vp install
pnpm --dir apps/web run setup:dev-vars
pnpm --dir apps/web run db:migrate:local
portless
```

`portless` は `portless.json` の設定で開発サーバーを起動し、`https://base.localhost` へ中継します。`vp run dev` は中継なしで開発サーバーだけを起動します。

画面とAPIは `https://base.localhost` です。APIは `/api` 配下にあります。直接の接続先は `http://127.0.0.1:18787` ですが、パスキーはIPアドレスのoriginで使えないため、ブラウザではホスト名で開きます。ホスト名は `portless.json` が正本です。

秘密値は `apps/web/.env` に生成します。既存のファイルに署名鍵 `BETTER_AUTH_SECRET` がなければ、セットアップがその鍵だけを追加します。開発用のD1には新しい空のDBを使い、実データや配備先の秘密値は持ち込まないでください。

ローカル設定は `apps/web/wrangler.local.json` です。開発用のAccess除外には `ACCESS_MODE=local` と規定のローカルoriginが必要です。接続先のoriginと `API_ORIGIN` を一致させてください。

## 現場アプリを試す

`ENABLED_OPT_IN_APPS` に `collection` を含めると、従業員名簿とつながる台帳をMCPから作成できます。[図書貸出の定義例](examples/library.json)と[作成・検索・返却の手順](.docs/features/app/connected-apps.md)を参照してください。初期化とサインインの後、在籍中の従業員にひも付いたアカウントを使います。

[運用監視の設定](.docs/features/system/observability.md)に、MCP の失敗や検索負荷の調査手順とログの転送範囲をまとめています。

## 初期化とサインイン

人のサインインは、パスワード・パスキー・OIDCから一つを配備ごとに選びます。`SIGN_IN_METHOD` に `password`、`passkey`（未設定時）、`oidc` のいずれかを設定します。それ以外の値ではサインインを受け付けません。選ばなかった方式の入口は404になります。

`SIGN_IN_METHOD`、`IDENTITY_ISSUER`、`OIDC_CLIENT_ID` は公開可能な配備設定です。ローカルでは、管理対象外の `apps/web/.env` に設定します。`PEPPER_SECRET` と `OIDC_CLIENT_SECRET` は `apps/web/.env` または配備先の秘密値へ保存します。

OIDCを選ぶときは、発行者を `IDENTITY_ISSUER`、client IDを `OIDC_CLIENT_ID` に設定し、IdPへ戻り先 `https://<host>/api/auth/oidc/callback` を登録します。認可codeとPKCEを使い、confidential clientなら `OIDC_CLIENT_SECRET` も設定します。ID tokenの `sub` に結び付いた有効な `oidc` のIdentityを持つAccountだけがサインインできます。

従業員データは自動投入しません。`apps/web/.env` のBOOTSTRAP_TOKENと、確認済みの会社情報を使って初期化します。

```sh
pnpm --dir apps/cli start bootstrap --help
pnpm --dir apps/cli start bootstrap --email you@example.com \
  --company-data /path/to/confirmed-company.json \
  --idempotency-key "$COMMAND_ID" --token "$BOOTSTRAP_TOKEN"
```

初回は初期アカウントを作ります。パスワード方式では、サーバーに `PEPPER_SECRET` を設定し、初期パスワードを環境変数 `BASE_BOOTSTRAP_PASSWORD` で渡して `bootstrap --sign-in-method password` を実行します。秘密値を引数や履歴に残さないでください。パスキーの配備では、表示されたパスキー招待のURLをブラウザで開いてパスキーを登録します。OIDCの配備では `--oidc-subject` に初期管理者のIdPのsubjectを渡すと、そのIdentityでサインインできるアカウントを作ります。`pnpm --dir apps/cli start login` でログインしてから、同じコマンドをもう一度実行すると会社を初期化します。

会社情報JSONには以下の形式を使います。実際の情報を記入したファイルはリポジトリ外に置いてください。

```json
{
  "name": "Example User",
  "code": "E001",
  "organization_name": "Example Organization",
  "representative_name": "Example Representative",
  "initial_responsibilities": [],
  "hire_date": "2026-01-01",
  "employment_type": "FULL_TIME",
  "locale": "ja-JP",
  "time_zone": "Asia/Tokyo",
  "fiscal_year_start_month": 4,
  "reason": "Confirmed initial organization facts"
}
```

COMMAND_IDはUUIDを使用します。初期化後はBOOTSTRAP_TOKENを設定から除去してAPIを再起動します。

パスキーの配備でアカウントを追加するときは、管理者がパスキーのIdentityを作り、返ったパスキー招待のURLを本人へ渡します。OIDCの配備では、IdPのsubjectを指定して `oidc` のIdentityを作ります。パスキーを失くした人には `POST /api/system/accounts/{accountId}/passkey-enrollments` で招待を発行し直します。発行できるのは、相手の権限を全て自分も持つ管理者だけです。管理者が全員サインインできなくなったときは、BOOTSTRAP_TOKENを一時的に設定し、`POST /api/system/passkey-recoveries` で復旧用の招待を発行します。

パスキーの招待を使って復旧すると、以前のパスキーとセッションは失効します。既存の鍵を残して追加するときは、本人がサインインし直してから追加します。

従業員を同時に登録する `POST /api/company/employee-registrations` も配備の方式を使います。パスワード方式は `password`、OIDC方式は `oidc_subject` を指定し、パスキー方式では返された招待を本人へ渡します。別方式の資格情報を一緒に送ると拒否します。ロールは `role` で選んだときだけ付きます。選ばずに登録した人には、所属する部署とチームに付いたロールだけが効きます。

CLIの `login` はデバイス認証です。表示されたURLをブラウザで開き、サインインし直してコードを承認します。MCPの接続先には利用者自身のBearerを送ります。再認証が必要な管理操作は、ブラウザでサインインした直後（5分以内）だけ行えます。OIDCではIdPで認証した時刻（`auth_time`）で判定し、再認証のときはIdPに認証し直しを求めます。

外部の認証サービスで管理操作やCLIへのログインを使うには、`max_age=0` による再認証と、ID tokenの `auth_time` が必要です。本人確認した時刻を証明できないサービスでは、通常のログインだけを受け付け、再認証を必要とする操作は拒否します。

## Service Bindingによる照会と操作

同じCloudflare accountの別Workerは、Service Binding RPCでAPIへaccess tokenを渡し、その本人のAccountを照会したり、その本人としてHTTP APIを呼んだりできます。RPC入口はWorkerの `ServiceBindingEntrypoint` で、公開URLやHTTP APIからは到達できません。methodは `whoami(accessToken)` と `request(accessToken, input)` です。

受理するtokenは、外部IdPが発行したEdDSAの `at+jwt` で、`aud` が `SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE` と一致する単一値のものだけです。発行者と検証鍵は `IDENTITY_ACCESS_TOKEN_ISSUER`（未設定なら `IDENTITY_ISSUER`）と `IDENTITY_JWKS`（未設定なら発行者のOpenID Connect discovery）を共有します。`sub`、`client_id`、`scope`、`iat`、`exp`、`jti` を必須とし、委任や交換を表す `act` を持つtokenは拒否します。`sub` は有効なIdentity bindingを通じてactiveな人のAccountへ対応付けます。

`SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE` が未設定、空、または `IDENTITY_ACCESS_TOKEN_AUDIENCE` や `IDENTITY_AUDIENCE` と同じ値のとき、RPC入口は全ての呼び出しを拒否します。HTTP APIは、Bearerとしてこのaudienceを含むtokenを受理しません。そのため同じ値を設定すると、HTTP APIの外部access tokenも拒否されます。

`whoami` の結果は `{ ok: true, account: { accountId } }`、または `{ ok: false, reason: "rejected" | "unavailable" }` です。拒否の理由は返しません。`unavailable` は検証鍵やDBを一時的に使えない状態を表します。

`request` は、tokenを `whoami` と同じ規則で検証したあと、HTTP APIと同じappへ要求を通します。routing、入力検証、認可、監査、エラーの形はその本人がHTTP APIを呼んだときと同じで、権限の無い操作は同じ403になります。検証済みの本人はWorker内部でだけ渡し、Authorization headerやHTTP要求からは指定できません。どの操作を利用者へ開くかは、bindingを持つWorkerが決めます。

`input` は `{ method, path, query, body }` です。`method` は `GET`、`HEAD`、`POST`、`PUT`、`PATCH`、`DELETE` のいずれか、`path` は `/` で始まる絶対pathで、scheme、host、`..`、query、fragmentを含められません。ASCII以外の文字などURLで符号化が必要な文字は、呼び出し側で百分率符号化して渡します。`query` は文字列の値だけを持つobject（100件まで）、`body` はJSONとして送る値（1 MBまで、GETとHEADでは不可）です。不正な入力は `{ ok: false, reason: "rejected" }` になり、appを呼びません。headerは渡せないため、`idempotency-key`、`if-match`、再認証などのheaderを必要とする操作はまだ呼べません。

デバイス認証の承認やパスキー招待の発行のように、認証済みの本人から別の資格情報を発行する経路は、RPCからは拒否します。短命のtokenを長命の資格情報へ変えさせないためです。

`request` の結果は `{ ok: true, status, headers: { contentType }, body, truncated }` です。JSONの応答は解析した値、それ以外は文字列で返します。本文が1 MBを超えるときは先頭1 MBを文字列で返し、`truncated` をtrueにします。

HTTP APIのレート制限は接続元IP単位です。RPCの要求には接続元IPが無いため、全てのRPC要求とIPの無い要求が一つの枠を共有します。Account単位の制限はまだありません。

呼び出す側のWorkerは、wrangler設定で次のようにbindingを宣言します。`service` にはAPIのWorker名を指定します。

```jsonc
{
  "services": [
    {
      "binding": "API",
      "service": "your-api-worker-name",
      "entrypoint": "ServiceBindingEntrypoint",
    },
  ],
}
```

```ts
const result = await env.API.whoami(accessToken)
if (result.ok) console.log(result.account.accountId)

const profile = await env.API.request(accessToken, {
  method: "GET",
  path: "/company/current-profile",
})
if (profile.ok && profile.status === 200) console.log(profile.body)
```

## CLIとMCP

ローカルでは、ルートの `.mcp.json` が `apps/web/local-mcp.ts` をNode.jsとtsxで起動し、標準入出力で通信します。ツールの一覧取得に認証設定は不要で、止めた機能のツールも含む全てが出ます。業務操作には `portless` で起動したローカル API と、初期化後に `pnpm --dir apps/cli start login` で取得した本人のセッションを使います。接続先は `https://base.localhost` に固定し、資格情報を `.mcp.json` に書き込みません。ローカルのHTTPS接続にはOSが信頼する証明書を使います。

CLIはアカウントと従業員の管理に使います。`base` コマンド、`BASE_API` などの環境変数を使用します。API接続先ごとに認証情報を分けて保存します。

```sh
pnpm --dir apps/cli start --help
pnpm --dir apps/cli start login --help
```

リモートMCPはステートレスなStreamable HTTPで、各POSTにBearerを要求します。MCPからはブラウザのCookieやホストのローカルファイルを使いません。ツール呼び出しは同じWorker内の業務APIを経由し、APIの認可・監査・競合処理を適用します。ツールの一覧は、どのアカウントにも同じものを返します。使う権限が無いツールは、呼んだときに断ります。一覧から消えるのは、`ENABLED_OPT_IN_APPS` と `DISABLED_DEFAULT_APPS` で止めた機能のツールだけです。

- `CONNECTION_PROFILE=access` が既定です。`/api` と `/mcp` をAccessで保護します。
- `both` は `/connector` 完全一致だけを専用の認証に切り替えます。
- `connector` は専用のMCPだけを公開します。この構成ではCLI、初期設定や人の判断に使うページも閉じます。必要な初期設定を済ませてから切り替えてください。

接続先の設定、資格の分離、認可サーバーの役割は[接続方式](.docs/features/system/connection-profiles.md)を参照してください。

Service Bindingの`request`で評価APIを呼ぶ書き込みでは、UUIDの`idempotencyKey`を指定します。APIと同じ理由・期待版・判断対象・権限の検証が適用され、任意のHTTP headerや主体の指定は受け付けません。

## 目標管理と評価

Companyの標準機能である `reviews` contextが評価期間・目標・自己評価・評価者の評価を所有し、承認はSystem、判断資格はCompanyを使います。画面は追加せずAPIとMCPを提供します。

MCPの`review_cycles_create`で評価期間を作り、本人が`review_sheets_create`で目標を作ります。`review_sheets_command`から提出・訂正・自己評価・取消を行います。承認・差戻し・却下は人がブラウザーの判断の画面で行い、MCPの`decision_url`がその画面のURLを返します。評価者は`review_sheets_list`の`scope: "inbox"`で自分が現在判断できる案件を確認します。

期間ごとに評価尺度と区分配分を指定でき、上期・下期や「目標70％・行動30％」などの制度を固定します。省略時は5段階・目標100％です。

操作前には`review_sheets_show`で期待版と`decision_target`を取得します。変更には理由とUUIDの`idempotency_key`が必要です。同じ要求を再送するときは同じキーを使い、409では読み直して内容を再確認します。

権限、状態、MCPの操作手順は[評価contextの仕様](.docs/features/talent/performance-review.md)を参照してください。

## 検証とDB

```sh
vp run check
vp run test
```

コードを整形するには `vp run format`、lintだけを実行するには `vp run lint` を使います。

試験のDBは `packages/core/migrations` を全て適用した結果の複製です。表の定義の写しは置きません。

スキーマの整合性や制約、移行失敗時のロールバックは、Node.js標準の `node:sqlite` でその複製を開いて検証します。Drizzleを通す処理や一括更新の競合は `*.d1.test.ts` に置き、ローカルD1で検証します。

新規DBにはSystem・Companyと評価contextのテーブル、view、制約、初期カタログを作成します。実データや社員の初期データは投入しません。ローカルD1の受入テストで初期化、認証、雇用、組織、判断資格、承認、通知、監査を検証します。

新規インストール用の基盤であり、他の製品の稼働DBへこのmigrationを適用しないでください。

開発規約は `AGENTS.md` と各contextの `README.md` に集約しています。

## 配備

配備先は管理対象外の `apps/web/wrangler.jsonc` に定義します。開発用設定は配備しません。`main`、互換設定、定期起動はローカル設定を参照し、配備先専用のDB、添付用バケット、`API_RATE_LIMITER`、保護対象ホストを設定します。DBの `migrations_dir` にはローカル設定と同じ `../../packages/core/migrations` を指定します。既定の公開ホストとプレビューURLは無効にします。

`API_ORIGIN`、`CORS_ORIGIN`、`COMPANY_TIME_ZONE`、`ACCESS_ISSUER`、`ACCESS_AUDIENCE` と認証方式を指定します。`ACCESS_MODE=local` は配備先で使用しません。`BETTER_AUTH_SECRET` は32文字以上のランダム値とし、`JWT_SECRET`、`AUDIT_HMAC_SECRET`、認証方式や添付に応じた鍵とともに配備先の秘密値に保存します。

`vp run build` はローカルで型とWorkerを生成し、配備しません。リモートのDB変更と配備は別々の操作です。承認された環境だけで次の順に実行してください。DB変更の前に適用履歴を照合します。

```sh
pnpm --dir apps/web run db:migrate
pnpm --dir apps/web run deploy
```

## リリース

バージョンはリリース日の暦日で `vYYYY.MM.DD` とします。同じ日に2回目以降を出すときは `vYYYY.MM.DD.2` のように連番を付けます。

`packages/core/package.json` の `version` は、同じ暦日をsemverとして有効な `YYYY.MMDD.N` で表します。`MMDD` は先頭の0を除いた月日、`N` は同じ日の連番で、最初の版は0、`.2` を付けた版は2です。たとえば `v2026.11.05` は `2026.1105.0`、`v2026.11.05.2` は `2026.1105.2` になります。月日を一つの数にするため、版は日付の順に並びます。

`main` は開発の統合先、`release` はリリース済みの版だけを指すブランチです。`release` はタグへの早送りだけで進め、直接コミットしません。配備先の自動ビルドは `release` を対象にします。

1. `CHANGELOG.md` の「未リリース」の内容を、新しいバージョンと日付の見出しへ移し、`packages/core/package.json` の `version` を同じ暦日の版にする
2. `chore(release): vYYYY.MM.DD` としてコミットし、同じ名前の注釈付きタグを付ける
3. `main` とタグを push し、`release` をそのタグへ早送りする
4. 該当バージョンの `CHANGELOG.md` の節を本文にして GitHub Release を作る

```sh
git tag -a vYYYY.MM.DD -m vYYYY.MM.DD
git push origin main vYYYY.MM.DD
git push origin vYYYY.MM.DD^{commit}:refs/heads/release
gh release create vYYYY.MM.DD --title vYYYY.MM.DD --notes-file <notes>
```

変更は `main` へ入るたびに `CHANGELOG.md` の「未リリース」へ追記します。
