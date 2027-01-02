# 請求の予定

一つの取引について、いつ、いくら請求するかの予定と、請求した事実を所有する。請求書、税額、入金は `accounting/invoice`、帳簿は `accounting/journal` が持つ。予定からこれらの台帳に書き込まない。

## 版と記録

- `billing_plan_revisions` に版を追記する。予定を立てる、直す、請求済みにする、請求前に戻す、のどれも次の版で表す。回（`lines`）は版の中に番号の順で持ち、別の表に分けない。総額との照合も、請求済みの回を変えないことの確かめも、一つの版を読めば済む。
- 版の種類ごとの回の変え方は `BillingPlanEntity` が決める。請求済みにする版と戻す版は、回の状態のほかを変えないので、`BillingPlanChangeValue.isMoveOf` が前の版と比べる。
- 元の記録（`basis`）と相手は、最初の版から変えない。元の記録が使えるかは、最初の版だけ、入口が受注、案件、契約の公開操作で読んで真偽を渡す（`apps/web/src/api/http/accounting/is-sale-basis-usable.ts`）。後の版でも確かめると、受注の取消や契約の終了の後に、それまでの請求を記録し終えられない。
- 相手の名前と版が最新かは、最初の版と、名前か版を替える版だけで確かめる。入口が `external/counterparty` の `is-customer-version-current` で読んで真偽を渡す。
- 数が少ないので、最新の版の表は持たず、版の最大と比べる。

## 閲覧と監査

保存と閲覧を、対象 `billing_plan` の監査に識別子と版だけで残す。額、名前、検索語を、監査にも、断る文にも入れない。

## データベースの保護

版の連番と、更新と削除の拒否は、名前が `_billing_plans.sql` で終わるmigrationのtriggerでも確かめる。同じ元の記録の予定は、保存の前に `BillingPlanRepository.isBasisTaken` で断り、同時に二つ届いたときは一意索引 `billing_plan_basis_once` が片方を断る。索引の条件は最初の版だけで、元の記録の無い予定には効かない。

索引 `billing_plan_counterparty` は取引先から予定を引く。請求する日の絞り込みと名前の検索は全ての版を読むが、4万件の版でそれぞれ約0.06秒と約0.11秒なので、索引を持たない。

## 他のcontextへの公開

- `interface/operations/prepare-billing-plan-invoice` は予定を指定した請求書の下書きを照合する。交付と取消では、対象の回だけを変えた版と監査の文を返す。呼び出し側は同じ主体の権限を再確認する文と、請求書の版と一緒に保存する。回に残る `invoice_id` は請求書の交付でだけ付き、同じ請求書の取消でだけ外れる。
- `interface/queries/is-counterparty-referenced-by-billing-plans` は、取引先を相手にした予定があるかを答える。取引先を消す入口が使う。
- `interface/queries/is-project-referenced-by-billing-plans` は、案件を元にした予定があるかを答える。案件を消す入口が使う。

## 検証

版の形と回の変え方は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物、一覧の計算、絞り込み、索引の使い方は `infrastructure/repositories` の隣のローカルD1の試験で確かめる。権限、元の記録、同時の最初の登録、会社の日付の境目、監査、再送、同時の訂正、取引先と案件の削除は `apps/web/src/routes/accounting.billing-plans.d1.test.ts`、行のあるDBへの移行は `apps/web/src/api/http/accounting/billing-plans-migration.d1.test.ts` で確かめる。

未請求の回の一覧は最新版に案件の可視範囲を適用し、回の単位で請求日順にページを作る。同じページに同じ予定の回が並ぶときは版の閲覧を一件にまとめる。
