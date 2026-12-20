# Contexts

バックエンドの機能は次の構成で所有する。

```text
packages/core/src/contexts/<分類>/<context>/
  domain/
  application/
  infrastructure/
  interface/       他のcontextに公開する操作

apps/web/src/routes/<分類>.<resource>.$name.ts
apps/web/src/lib/<context>/
  test/
```

- `system` 内の各所有者は他の分類へ依存しない。
- `company` が他の分類から参照できるのは `system` だけ。分類内の業務判断は登録された依存順序を守る。
- 削除可能な各 App は独立した業務コンテキストにし、`system` と `company` だけを利用できる。業務同士では依存しない。
- 複数コンテキストの合成は `apps/web/src/api`、HTTP の入口は `apps/web/src/routes` が担い、コンテキストから API root へ逆依存しない。
- `src/lib` はコンテキスト、API、DBに依存しない中立な共通処理だけを持つ。
- Interface は Hono、Infrastructure は Drizzle・D1などの実装技術を利用してよい。
- SQLはDrizzleのschemaの表と列から組み、`@/lib/d1/to-d1-statement` でD1の文に変えて `db.batch` に並べる。新しく書くSQLと触れたSQLは文字列で書かない（`.docs/decisions/005-drizzle-built-d1-statements.md`）。
- Infrastructure 直下は `repositories/`、`adapters/` と必要な `errors.ts` に限定する。物理定義は `database/schema/<分類>/<所有者>` に、関連は `database/relations` に置く。Domain と Application はこれらに依存しない。
- `*.repository.ts` は集約ルートまたは Entity の永続化を担う、ファイル名と一致した単一の `XxxRepository` class だけに使う。照会、外部通信、通知、base64変換などは `adapters/` の単一 `XxxAdapter` class にする。
- Application はモデルの変更、参照検査、保存の順序を関数またはクラスで表す。SQL の組み立てと実行は永続化側に置く。一部の操作では同一バッチで検査する文を `D1PreparedStatement` 型で受け渡すため、現状は型まで含めた DB 非依存にはなっていない。
- Application、Repository、Adapter の constructor は、必要な依存をまとめた `constructor(private readonly c: Context)` だけにする。
- Application の `Context` は、HTTP runtime の `Context`（`@/env`）ではなく、利用する Repository と Adapter を port として並べた application 固有の `type Context = Readonly<{ ... }>` にしてよい。port は `Pick<XxxRepository, "findById" | "save">` のように実装 class から使うmethodだけを `import type` で切り出し、組み立ては interface（route、scheduled）が `new XxxRepository(c)` で行う。業務判断のテストは port へ型付きfakeを渡し、DBなしで検証する。fakeは D1、Drizzle、SQLのAPIを模倣せず、Repositoryのmethodが返す Domain model と失敗だけを返す。SQLの意味（upsert、条件付き更新、制約、transaction）は Repository の `*.d1.test.ts` でローカルD1に対して検証する。
- 型のためだけの `contracts` 層は作らず、型の所有レイヤーから `import type` する。
- `lib` は利用する最小のresourceまで下げる。`interface/lib`、`application/lib`、`http/utils`のようにlayer全体を覆う汎用bucketは作らない。
- context直下の各libraryはresource直下に`README.md`と直接テストを持ち、責務、対象外、公開入口、検証方法を固定する。配置だけを`lib`へ変えず、純粋な入力と出力、独立した変更理由、consumerが必要とする最小の公開面を維持する。
- Error classと失敗型は所有単位の`errors.ts`にまとめる。`errors/`、`*.error.ts`、`*.errors.ts`は作らず、別ファイルからre-exportしない。
- re-exportは禁止する。利用側は定義元を直接importする。
- 単一層のテストは実装の隣、複数層を横断するテストはcontext直下の単数形 `test/` に置く。複数形 `tests/` は作らない。

削除時は公開操作の利用者、外部キー、履歴の保存、移行手順とAPI登録を確認する。別の所有者のテーブルへの更新は、`database/statements/<分類>/<所有者>` が準備する文を利用する。文の準備から実行や業務ロジックに逆依存しない。

## 所有境界

- `system` は認証、認可、案件、判断、承認、実行許可、監査、通知、非同期処理、外部連携の汎用機構を所有する。
- `company` は法人、従業員、雇用、組織、所属、責任、権限、System Accountとの対応を所有する。
- `work/task` は作業依頼、`work/project` は案件台帳、`work/plan` は案件の工程、依存、作業報告を所有する。工程と作業報告の保存には、案件の `interface/queries/require-open-project` の文を合成側が同じバッチに並べる。新しい所有者と依存先は `scripts/web/check-domain-boundaries.ts` に登録する。
- `talent/recruitment` は求人、候補者と応募、候補者の消去を所有する。候補者の個人情報を持つため、応募の版は消去の記録がある候補者だけを削除できる。
- `external` は社外の組織と部署の木、社外の人物、所属、連絡先、取引先、`catalog` は商品・サービス、`commerce` は商談・活動・見積・受注・契約・購買・在庫・営業目標を管理する。横断検索や一覧は各所有者の公開情報を合成する。
- `support/inquiry` は問い合わせ、回答とメモ、台帳にいない相手の結び付け、カスタマーハラスメントの事案、内容の消去の記録を所有する。相手はexternalの公開操作とCompanyの名簿、担当者と引き上げ先のロールはSystemの公開操作を合成側が呼び、同じバッチで照合する。
- `accounting/journal` は勘定科目、仕訳、締めの版を所有する。他のcontextからの仕訳の下書きは `interface/operations/open-journal-drafts` で受け、計上はしない。
- `accounting/tax` は消費税の規則の版と、自社と取引先の消費税の登録情報を所有する。税額と控除の割合の計算は `interface/operations/open-tax-calculator` で、他のcontextが保存する記録に結果と規則の版を固定させる。
- `accounting/invoice` は請求書、返還の請求書、入金と消し込みの版を所有する。発行者と税額、受注、契約、取引先、仕訳の下書きは各所有者の公開操作を合成側が呼び、同じバッチで照合する。
- `accounting/expense` は経費の申請、承認、取消と、払い戻した事実の版を所有する。支払先の登録と税額、証憑の添付、取引先、仕訳の下書きは各所有者の公開操作を合成側が呼び、同じバッチで照合する。
- `accounting/budget` は年度と月ごとの予算の版、承認を受けた確定と補正を所有する。明細の科目と実績は仕訳の `interface/queries/read-journal-accounts` と `read-posted-account-totals` を合成側が呼んで渡し、予実はドメインの純粋な関数で計算する。組織の単位はCompanyの公開操作で確かめる。
- `accounting/fixed-asset` は固定資産の台帳の版、期間の償却の記録、除却と売却を所有する。締めた期間は仕訳の `interface/queries/read-journal-date-closure`、仕訳の下書きは `open-journal-drafts` を合成側が呼び、同じバッチで照合する。組織の単位はCompanyの公開操作で確かめる。
- `governance/regulation` は規程と労使協定の版、承認を受けた確定、周知や届出などの手続きの記録、従業員の確認を所有する。ある日に有効で周知を記録した版は `interface/queries/read-effective-regulations` で他のcontextへ渡し、周知の無い版は渡さない。更新の担当者の在籍とアカウントはCompany、原本と通知はSystemの公開操作を合成側が呼び、同じバッチに並べる。
- `governance/resolution` は株主総会、取締役会、監査役会の会議、議題ごとの決議、議事録と署名の記録、決議の省略の提案と意思表示、定款の定め、閲覧と謄写の請求の版を所有する。出席する取締役と監査役と株主は、合成側がCompanyと株主名簿の公開の読み取りで固定した版を受け取り、株主の記載の版を確かめる文を同じバッチに並べる。決議の省略の状態と備置きの最後の日はドメインの純粋な関数で求める。
- `governance/shareholder` は株式の種類の版、株主名簿の記載と社外の人物か組織との結び付けの版、株式の異動、閲覧と謄写の請求の版を所有する。結び付ける相手はexternalの公開操作を合成側が呼び、同じバッチに並べる。持株と種類の合計はドメインの純粋な関数で求め、記載は社外の人物や従業員と自動で結び付けない。社外の人物か組織に結び付いた記載は `interface/queries/read-shareholders-linked-to` で他のcontextへ渡す。
- `compliance/privacy` は個人情報の請求、本人確認、対応の記録、第三者提供と受領の記録、保有個人データの公表事項を所有する。請求者と本人はexternalの公開操作とCompanyの名簿、承認はSystemの公開操作、開示の書き出しと消去は問い合わせとSystemの公開操作を合成側が呼び、他の業務の正本を書き換えない。
- `compliance/incident` は事故と漏えいの版、対応の経過、報告の要否の判定の版、報告と通知を送った記録を所有する。発見者はSystemの主体、担当者はCompanyの名簿とアカウントの対応、担当者への通知はSystemの通知の公開操作を合成側が呼ぶ。影響を受けた記録は参照だけを持ち、他の業務の記録を読まない。
- `compliance/whistleblowing` は通報と相談、担当者の状態の版と記録、通報の監査、担当者の指定と周知の記録を所有する。担当者の在籍とアカウント、承認、要求の主体は合成側がCompanyとSystemの公開操作で確かめて渡し、通報の中身を他の業務へ渡さない。
- `safety/health` は健康診断、面接指導、ストレスチェックの記録、健康の情報の担当者の指定、閲覧の記録、保存期間を過ぎた記録の消去を所有する。担当者の在籍と指定の承認は合成側がCompanyとSystemの公開操作で確かめて渡し、勤務の記録は識別子だけで指して勤怠を読まない。`safety/committee` は衛生委員会と安全委員会の構成と議事の記録、`safety/accident` は労働災害と労働者死傷病報告の提出の記録を所有する。三つとも入口はまだ合成していない。
- `asset/vehicle` は社用車の台帳の版を所有する。他のcontextへは `interface/queries/require-registered-vehicle` で車両が台帳にあることを確かめる文だけを渡す。`safety/driving` は安全運転管理者と副安全運転管理者の選任、アルコール検知器と点検、酒気帯びの有無の確認、運転の日誌の版を所有する。従業員はCompanyの名簿、車両は社用車の公開の文を合成側が呼び、同じバッチに並べる。二つとも入口はまだ合成していない。車両を消すときは、`safety/driving` の `interface/queries/require-vehicle-unreferenced` の文を合成側が削除と同じバッチに並べ、運転の記録が指す車両は消さない。
- `asset/license` はソフトウェアの契約の席数と、従業員への割当と回収の版を所有する。担当者と割り当てる従業員の在籍はCompanyの名簿、参照する契約の版は契約の台帳の公開操作を合成側が呼び、同じバッチで照合する。契約と割当は危険度の低い記録として全ての版ごと消せ、割当が指す契約はtriggerが消さない。
- `commerce/inventory` は在庫の品目と置き場の版、入出庫、棚卸の版を所有する。品目が指す商品、入庫が指す購買、出庫が指す受注は合成側が各所有者の公開操作で確かめ、その文を同じバッチに並べる。他のcontextへは `interface/queries/read-on-hand-quantities` で数量だけを渡す。
- `commerce/target` は期間の営業目標、段階ごとの確度、見込みの写しの版を所有する。見込みは商談の `interface/queries/read-forecast-opportunities`、実績は受注の `interface/queries/read-confirmed-order-totals` を合成側が呼んで渡し、見通しはドメインの純粋な関数で計算する。対象の組織と担当者、責任者、閲覧者はCompanyの公開操作、会社目標は目標の公開操作で確かめる。
- `goal/objective` は会社と組織の目標、指標の定義と目標値、実績値の版と閲覧の範囲を所有する。担当の組織、責任者、閲覧者、読む人の主務の組織はCompanyの公開操作を合成側が呼んで渡す。他のcontextが上位の目標を参照するときは `interface/queries/require-visible-objective` の文を、参照する側の保存と同じバッチに並べる。目標を消すときは、参照する側の `interface/queries/require-objective-unreferenced` の文を合成側が削除と同じバッチに並べる。
- `knowledge/announcement` は社内告知の版、掲載した日に固定した対象者、確認と未確認の人に知らせた記録を所有する。対象者はCompanyの名簿とアカウントの対応、通知はSystemの通知の公開操作を合成側が呼び、同じバッチに並べる。
- 人材、勤怠、資産、知識、現場アプリ、会計を含む[分類と所有者の一覧](../../../.docs/contexts.md)で、変更する事実の正本を確認する。

申請内容と業務上の実行規則は各 App が所有する。System は申請内容の変更不能な参照と digest、状態遷移、判断、承認、実行許可を所有し、Company は判断者の会社上の資格を解決する。System に Employee、Department、Company 固有のpermissionを追加しない。
