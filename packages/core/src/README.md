# Contexts

バックエンドの機能は次の構成で所有する。

```text
packages/core/src/contexts/<分類>/<context>/
  domain/
    entities/      識別子を持つ対象とその状態遷移
    values/        金額や承認対象の内容など、値で区別するもの
    services/      予実比較など、複数の対象にまたがる業務判断と計算
  application/     状態を変えるユースケース
  infrastructure/
    repositories/  Entityの保存
    adapters/      照会、外部通信、通知など
  interface/       他のcontextに公開する本体
    queries/
    operations/
    ports/         Companyだけが使う型の接続点
  permissions.ts   業務アプリの技術権限のキーと説明
  test/            テスト用データ、偽物、テスト専用の補助処理

packages/core/src/database/schema/<分類>/<context>.ts
apps/web/src/routes/<分類>.<resource>.$name.ts
apps/web/src/api/http/<話題>/
apps/web/tests/<話題>/
```

フォルダはここに書いた階層までにする。種類はフォルダで、話題はファイル名で表す。話題ごとのフォルダを足すと、ファイルが一つだけのフォルダが増え、置き場所の判断も人によって変わる。表の定義が複数のファイルに分かれる所有者だけは、`schema/<分類>/<context>/` に並べる。

- 業務に `lib` を作らない。計算、規則、語彙は、それが決める値のクラスとして `domain/values` に置く。税率や報告期限の表も、それを使って計算する値のクラスが private で持つ。複数の対象にまたがる計算は `domain/services` に置く。値とサービスから別のサービスを読み込まない。
- SQLの断片は、使うRepositoryかAdapterのメソッドにする。複数から使うなら、その読み取りを持つAdapterを一つ書いて呼ぶ。
- 公開操作と照会は `interface` のクラスで実装する。データ変換はそのクラスの private なメソッドにし、業務の中に `utils.ts` を作らない。
- 業務アプリの権限キーと説明は各context直下の `permissions.ts` にまとめ、Webで一覧にまとめる。SystemとCompanyの権限定義も、`system/authorization` と `company/workforce` の直下の `permissions.ts` に置く。
- `system` 内の各所有者は他の分類へ依存しない。
- `company` が他の分類から参照できるのは `system` だけ。分類内の業務判断は登録された依存順序を守る。
- 業務コンテキストは `system`、`company` と、登録した順番で下に並ぶ業務の公開操作を利用できる。逆向きには依存しない。規則は `contexts/README.md` に従う。ユースケースは `interface` を読まない。
- 在籍と権限の照合はCompanyの `EmployedActorAuthorization` がSystemの認可とCompanyの名簿で行う。HTTPでは `c.var.requireEmployedActor` から操作ごとに呼び出す。認可結果や複数の業務処理をまとめた `prepare*Actor` を作らない。
- 業務規則は所有者のドメイン、処理の順序と依存先の呼び出しはアプリケーションに置く。SystemとCompanyは公開操作を通じて一方向に利用する。
- 複数コンテキストの合成は `apps/web/src/api`、HTTP の入口は `apps/web/src/routes` が担い、コンテキストから API root へ逆依存しない。
- `src/lib` はコンテキスト、API、DBに依存しない中立な共通処理だけを持つ。
- Interface は Hono、Infrastructure は Drizzle・D1などの実装技術を利用してよい。
- SQLはDrizzleのschemaの表と列から組み、`@open-base/core/lib/d1/to-d1-statement` でD1の文に変えて `db.batch` に並べる。新しく書くSQLと触れたSQLは文字列で書かない（`.docs/decisions/005-drizzle-built-d1-statements.md`）。
- Infrastructure 直下は `repositories/`、`adapters/` と必要な `errors.ts` に限定する。物理定義は `database/schema/<分類>/<所有者>` に、関連は `database/relations` に置く。Domain と Application はこれらに依存しない。
- `*.repository.ts` は集約ルートまたは Entity の永続化を担う、ファイル名と一致した単一の `XxxRepository` class だけに使う。照会、外部通信、通知、base64変換などは `adapters/` の単一 `XxxAdapter` class にする。
- テスト専用の補助ファイル（`.test-support.ts`）は利用する層の数によらず各contextの `test/` に置く。単体テストは対象の隣に置く。
- Entity と値オブジェクトのコンストラクタは同じファイルに定義した `props: Props` 一つを受け取り、呼び出し側は項目名を指定する。業務上の各項目を独立した readonly プロパティで保持する。保存用のレコードや、検証していない入力を丸ごと保持しない。版を持つ記録は、検証済みの値オブジェクトを `version` に持ってよい。保存形式への変換は永続化側が担う。
- IDのように、確かめた文字列をほかの文字列と取り違えないよう区別する値は、`domain/values` に値のクラスを一つ置く。`new AccountIdValue({ value }).value` で作り、`AccountIdValue["value"]` の型の文字列として渡す。合わないときに例外ではない答えを返す所だけ、`AccountIdValue.isValid(value)` で確かめる。zodの `brand` はそのクラスだけが付け、`scripts/web/check-code-structure.ts` が検査する。認証や前の処理が確かめた値を確かめ直さない。
- 外部入力の形式は、HTTPとMCPの入口（`apps/web`）で検証する。保存や復元でも守る制約は対象の値やエンティティと一緒に定義する。検証ライブラリに合わせて `domain` の下に `schemas` を作らない。
- Application のユースケースは業務状態を変更する書き込みに限る。参照、集計、認可判定は `interface/queries` に置き、ユースケースだけが使う読み取りは `infrastructure/adapters` に置く。閲覧の監査だけを記録する処理も照会として扱う。書き込みを、確かめるユースケースと確定するユースケースに分けるときは、確かめる方も `application` に置き、確定する方だけが受け取る値を返す。
- Application は一つのユースケースを一つのクラスにし、公開する操作を `async execute(props: Props)` に限る。実行ごとの入力は同じファイルの `type Props` に明記する。ドメインの検証用スキーマから `Props` を推論しない。入力全体を外部のスキーマで再検証しない。業務上の制約はエンティティや値が保証する。入力項目は `Props` 直下に明記し、`props` に別名を付けずに参照する。SQL の組み立てと実行は永続化側に置く。同一バッチに必要な照合や書き込みを受け渡す場合、Application は具体的な SQL の型を知らず、型引数 `Effect` で準備側と保存側を対応付ける。
- 一つのファイルが公開するのは、そのファイルの目的の一つだけにする。型、定数、スキーマを添えない。`errors.ts`、`permissions.ts`、`lib/utils.ts` だけは名前を並べることが目的になる。業務の中で公開できるのはクラスか、一つの型だけのファイルとする。計算と検証は対象の値オブジェクトかEntityのメソッドにし、どの業務にも属さない関数だけを `lib/utils.ts` に置く。クラスの静的な項目としてもスキーマを公開しない。同じコードだから、という理由で公開しない。判断は `.docs/decisions/020-export-only-the-purpose.md` に書く。
- `packages/core/src/lib` の直下に置けるフォルダとファイルは `scripts/web/check-context-boundaries.ts` に登録したものに限る。どの業務にも属さない小さな関数は `lib/utils.ts` に足し、関数一つのためにフォルダを作らない。利用箇所が一つなら利用元に置く。
- ユースケースの失敗は文字列で返さず、`@open-base/core/lib/errors` の派生（`new ConflictError("invalid_order_transition")`）か所有者の `errors.ts` のErrorで返す。ドメイン、Repository、公開操作の失敗も同じ型にし、文字列からの対応表を作らない。原因は `cause` に残す。HTTPでは `if (result instanceof ApplicationError) throw toHttpException(result)` に揃える。
- 全contextの本番コードでは層を問わず、引数・変数宣言・代入に分割代入を使わない。`props.id` や `this.c.repository` のように参照元を明示する。
- 全層で実行環境には `@open-base/core/lib/database/execution-context` の `Context` を使い、再定義しない。Infrastructure は `constructor(private readonly c: Context)` だけを使う。Application で追加の依存を受け取る場合だけ、同じファイルに非公開の `type Deps` を定義し、第2引数を `private readonly deps: Deps` にする。
- 業務時刻（`now`）、認証の有効期限判定などに使う実時刻（`wallTime`）、UUID 生成（`uuid`）、DB 接続など共通の技術部品はリクエスト開始時に `c.var` に用意し、同じ実行環境を渡す。台帳の操作には認可済みの主体と監査を設定した `c.var.revisions` を使う。
- ユースケースごとに必要な Repository と Adapter を `Deps` にまとめる。Repository は `incidentsRepository: IncidentRepository` のように実体の型を直接指定し、操作の型を再定義したり `Pick` で切り出したりしない。Application から Infrastructure の Repository と Adapter への参照は `import type` に限る。組み立ては HTTP やバッチの入口が行う。業務判断のテストは Repository の操作を差し替え、DBなしで検証する。fakeは D1、Drizzle、SQLのAPIを模倣せず、Repositoryのmethodが返す Domain model と失敗だけを返す。SQLの意味（upsert、条件付き更新、制約、transaction）は Repository の `*.d1.test.ts` でローカルD1に対して検証する。
- 型のためだけの `contracts` 層は作らず、型の所有レイヤーから `import type` する。
- 失敗の符号は一つの型だけで返す。操作の対象が無ければ `NotFoundError("asset_not_found")`、参照先が無いか使えなければ `ConflictError("asset_unavailable")` とする。下の処理の失敗は符号の文字列ではなく `instanceof` で見分ける。`scripts/web/check-code-structure.ts` が検査する。
- Error classと失敗型は所有単位の`errors.ts`にまとめる。`errors/`、`*.error.ts`、`*.errors.ts`は作らず、別ファイルからre-exportしない。
- re-exportは禁止する。利用側は定義元を直接importする。
- 単一層のテストは実装の隣、複数層を横断するテストはcontext直下の `test/` に置く。HTTPを通すテストは `apps/web/tests/<話題>/` か、対象のrouteの隣に置く。

削除時は公開操作の利用者、外部キー、履歴の保存、移行手順とAPI登録を確認する。別の所有者のテーブルへの更新は、`database/statements/<分類>/<所有者>` が準備する文を利用する。文の準備から実行や業務ロジックに逆依存しない。

## 所有境界

- `system` は認証、認可、案件、判断、承認、実行許可、監査、通知、定期処理の実行記録、外部接続の汎用機構を所有する。
- `company` は法人、従業員、雇用、組織、所属、責任、権限、System Accountとの対応を所有する。
- `work/task` は作業依頼、`work/project` は案件台帳、`work/plan` は案件の工程、依存、作業報告を所有する。工程と作業報告は、案件が開いているかを案件の `interface/queries/is-project-open` で保存の前に確かめる。新しい所有者と依存先は `scripts/web/check-domain-boundaries.ts` に登録する。
- `talent/recruitment` は求人、候補者と応募、候補者の消去を所有する。候補者の個人情報を持つため、応募の版は消去の記録がある候補者だけを削除できる。
- `external` は社外の組織と部署の木、組織どうしの関係、社外の人物、所属、連絡先、取引先とその振込先の口座と与信の限度額、取引を始める前の確認、`catalog` は商品・サービス、`marketing` はまだ取引の話になっていない相手（リード）と声掛けの企画（キャンペーン）、`commerce` は商談・活動・見積・受注・契約・外で行った署名の記録・購買・在庫・営業目標を管理する。横断検索や一覧は各所有者の公開情報を合成する。
- `support/feedback` は、この基盤を使う人の報告、返信、ラベルを所有する。報告した人と、全員の報告を読めるかは入口が渡す。
- `support/inquiry` は問い合わせ、回答とメモ、台帳にいない相手の結び付け、カスタマーハラスメントの事案、内容の消去の記録を所有する。相手、従業員、指すリードと商談は入口が読んで渡し、担当者と引き上げ先のロールはSystemの公開操作で保存の前に確かめる。
- `accounting/journal` は勘定科目、仕訳、締めの版を所有する。他のcontextからの仕訳の下書きは `interface/operations/journal-drafts` で受け、計上はしない。
- `accounting/tax` は消費税の規則の版と、自社と取引先の消費税の登録情報を所有する。税額と控除の割合の計算は `interface/operations/tax-calculator` で、他のcontextが保存する記録に結果と規則の版を固定させる。
- `accounting/billing` は請求の予定と、請求した事実の版を所有する。元の受注、案件、契約と、相手の取引先は、入口が公開操作で読んで真偽を渡す。請求書も仕訳の下書きも作らない。
- `accounting/revenue` は月ごとの売上の予定と、計上した事実の版を所有する。元の受注の明細、案件、契約と、相手の取引先は、入口が公開操作で読んで真偽を渡す。同じ売上を指すほかの記録も入口が読んで渡し、Repositoryが保存と同時にも二重の計上を断る。請求の予定、請求書、仕訳には何も渡さない。
- `accounting/invoice` は請求書、返還の請求書、入金と消し込みの版を所有する。受注、契約、取引先は入口が読んで渡し、発行者と税額はAdapterが読んで保存の前に確かめ、仕訳の下書きは版と同じバッチで保存する。
- `accounting/payment-request` は、届いた請求書を払う依頼、承認、取り消しの版を所有する。取引先、口座、購買は入口が公開操作で読んで真偽を渡し、承認の本文に載せる口座の番号は、版に写さずに `external/bank-account` の公開操作で読む。証憑の添付の紐付けは版と同じバッチで保存する。払った事実は持たず、仕訳の下書きも作らない。
- `accounting/expense` は経費の申請、承認、取消と、払い戻した事実の版を所有する。取引先は入口が読んで渡し、支払先の登録と税額はAdapterが読んで保存の前に確かめ、証憑の添付の紐付けと仕訳の下書きは版と同じバッチで保存する。
- `accounting/budget` は年度と月ごとの予算の版、承認を受けた確定と補正を所有する。明細の科目は入口が仕訳の `interface/queries/read-journal-accounts` で読んで渡し、実績は照会が `read-posted-account-totals` で読み、予実はドメインの純粋な関数で計算する。組織の単位はCompanyの公開操作で確かめる。
- `accounting/fixed-asset` は固定資産の台帳の版、期間の償却の記録、除却と売却を所有する。締めた期間は仕訳の `interface/queries/read-journal-date-closure`、仕訳の下書きは `journal-drafts` をRepositoryが呼び、締めの確認と下書きの保存を同じバッチで行う。組織の単位はCompanyの公開操作で確かめる。
- `governance/regulation` は規程と労使協定の版、承認を受けた確定、周知や届出などの手続きの記録、従業員の確認を所有する。ある日に有効で周知を記録した版は `interface/queries/read-effective-regulations` で他のcontextへ渡し、周知の無い版は渡さない。更新の担当者の在籍とアカウントはCompanyの公開操作で確かめ、原本の紐付けと通知は版と同じバッチで保存する。
- `governance/resolution` は株主総会、取締役会、監査役会の会議、議題ごとの決議、議事録と署名の記録、決議の省略の提案と意思表示、定款の定め、閲覧と謄写の請求の版を所有する。取締役と監査役の任期はCompanyの公開操作で読み、株主の記載の版は 入口が `governance/shareholder` の公開の照会で読んで渡す。決議の省略の状態と備置きの最後の日はドメインの純粋な関数で求める。
- `governance/shareholder` は株式の種類の版、株主名簿の記載と社外の人物か組織との結び付けの版、株式の異動、閲覧と謄写の請求の版を所有する。結び付ける相手は入口がexternalの公開の照会で読んで渡す。持株と種類の合計はドメインの純粋な関数で求め、記載は社外の人物や従業員と自動で結び付けない。社外の人物か組織に結び付いた記載は `interface/queries/read-shareholders-linked-to` で他のcontextへ渡す。
- `compliance/privacy` は個人情報の請求、本人確認、対応の記録、第三者提供と受領の記録、保有個人データの公表事項を所有する。請求者と本人はexternalの公開操作とCompanyの名簿、承認はSystemの公開操作、開示の書き出しと消去は問い合わせとSystemの公開操作を合成側が呼び、他の業務の正本を書き換えない。
- `compliance/incident` は事故と漏えいの版、対応の経過、報告の要否の判定の版、報告と通知を送った記録を所有する。事故管理のアダプターがSystemの公開操作で発見者の照合と通知を行い、Companyの名簿で担当者の在籍とアカウントを確認する。影響を受けた記録は参照だけを持ち、他の業務の記録を読まない。
- `compliance/whistleblowing` は通報と相談、担当者の状態の版と記録、通報の監査、担当者の指定と周知の記録を所有する。担当者の在籍とアカウント、承認、要求の主体は合成側がCompanyとSystemの公開操作で確かめて渡し、通報の中身を他の業務へ渡さない。
- `safety/health` は健康診断、面接指導、ストレスチェックの記録、健康の情報の担当者の指定、閲覧の記録、保存期間を過ぎた記録の消去を所有する。担当者の在籍と指定の承認は合成側がCompanyとSystemの公開操作で確かめて渡し、勤務の記録は識別子だけで指して勤怠を読まない。`safety/committee` は衛生委員会と安全委員会の構成と議事の記録、`safety/accident` は労働災害と労働者死傷病報告の提出の記録を所有する。
- `asset/vehicle` は社用車の台帳の版を所有する。他のcontextへは `interface/queries/is-vehicle-registered` で車両が台帳にあるかだけを答える。`safety/driving` は安全運転管理者と副安全運転管理者の選任、アルコール検知器と点検、酒気帯びの有無の確認、運転の日誌の版を所有する。従業員と車両は入口が読んで渡す。車両を消すときは、`safety/driving` の `interface/queries/is-vehicle-referenced-by-driving` を入口が読んで渡し、運転の記録が指す車両は消さない。
- `asset/license` はソフトウェアの契約の席数と、従業員への割当と回収の版を所有する。担当者と割り当てる従業員の在籍は入口がCompanyの名簿を読んで渡し、参照する契約も入口が契約の台帳を読んで渡す。契約と割当は危険度の低い記録として全ての版ごと消せ、割当が指す契約はtriggerが消さない。
- `commerce/inventory` は在庫の品目と置き場の版、入出庫、棚卸の版を所有する。品目が指す商品、入庫が指す購買、出庫が指す受注は、入口が各所有者の公開の照会で読んで渡す。他のcontextへは `interface/queries/is-offering-referenced-by-inventory` で、品目のどれかの版が商品を指しているかだけを答える。
- `commerce/target` は期間の営業目標と見込みの写しの版を所有する。見込みと実績は、商談の `interface/queries/read-forecast-opportunities` をAdapterが読み、ドメインの純粋な関数で計算する。対象の組織と担当者、責任者、閲覧者、今日の組織の木はCompanyの公開操作、会社目標は目標の公開の照会を入口が読んで渡す。
- `goal/objective` は会社と組織の目標、指標の定義と目標値、実績値の版と閲覧の範囲を所有する。担当の組織、責任者、閲覧者、読む人の主務の組織はCompanyの公開操作を合成側が呼んで渡す。他のcontextは、参照する目標が見えるかを入口が `interface/queries/is-objective-visible` で読む。目標を消すときは、案件と営業目標のどれかの版が指しているかを入口が読んで渡し、指していれば断る。
- `knowledge/file` は記録に付けるファイルの版と、付いている記録を所有する。付けられる記録の種類と、見られる人は、入口が付いた記録の持ち主に確かめて決める。本体はSystemの添付に結ぶ。
- `knowledge/announcement` は社内告知の版、掲載した日に固定した対象者、確認と未確認の人に知らせた記録を所有する。告知のドメインが通知対象を決める。Companyの名簿とアカウント対応を読み、Systemの通知を掲載と同じバッチに並べる。
- 人材、勤怠、資産、知識、現場アプリ、会計を含む[分類と所有者の一覧](../../../.docs/contexts.md)で、変更する事実の正本を確認する。

申請内容と業務上の実行規則は各 App が所有する。System は申請内容の変更不能な参照と digest、状態遷移、判断、承認、実行許可を所有し、Company は判断者の会社上の資格を解決する。System に Employee、Department、Company 固有のpermissionを追加しない。
