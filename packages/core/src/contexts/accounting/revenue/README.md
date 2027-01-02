# 売上の計上

一つの取引の売上を、どの月に、いくら計上するかの予定と、計上した事実を所有する。請求の日と額は `accounting/billing`、帳簿は `accounting/journal` が持ち、月次照合で帳簿から全社の収益を読み、円の税抜の計上額と差を求める。設定に応じて仕訳の下書きを作る。

## 版と記録

- `revenue_schedule_revisions` に版を追記する。予定を立てる、直す、計上済みにする、予定に戻す、のどれも次の版で表す。月（`lines`）は版の中に月の順で持ち、別の表に分けない。総額との照合も、計上済みの月を変えないことの確かめも、一つの版を読めば済む。
- 版の種類ごとの月の変え方は `RevenueScheduleEntity` が決める。計上済みにする版と戻す版は、月の状態と計上した日のほかを変えないので、`RevenueScheduleChangeValue.isMoveOf` が前の版と比べる。
- 元の記録（`basis`）と相手は、最初の版から変えない。受注は明細の番号まで指す。番号を省けるようにすると、受注の全体と明細の一つが重なっても気づけない。元の記録が使えるかは、最初の版だけ、入口が受注、案件、契約の公開操作で読んで真偽を渡す（`apps/web/src/api/http/accounting/is-sale-basis-usable.ts`）。
- 受注の明細と、それを引き受けた案件は、同じ売上を指す。どの記録が同じ売上を指すかは、入口が `work/project` の公開操作で読んで渡す（`apps/web/src/api/http/accounting/read-same-sales.ts`）。計上が売上を持つようになる版、つまり総額が0でない最初の版と、総額を0から増やす版で、ほかの記録の計上が売上を持つかを確かめる。
- 相手の名前と版が最新かは、最初の版と、名前か版を替える版だけで確かめる。入口が `external/counterparty` の `is-customer-version-current` で読んで真偽を渡す。
- 数が少ないので、最新の版の表は持たず、版の最大と比べる。

## 閲覧と監査

保存、閲覧、月ごとの合計を、対象 `revenue_schedule` の監査に識別子と版だけで残す。合計は、数えた全ての計上を千件ずつに分けて残す。額、名前、検索語を、監査にも、断る文にも入れない。

## データベースの保護

版の連番と、更新と削除の拒否は、名前が `_revenue_schedules.sql` で終わるmigrationのtriggerでも確かめる。二重の計上は、保存の前に `RevenueScheduleRepository` の `isBasisTaken` と `isRevenueHeld` で断る。同時に二つ届いたときは、同じ元の記録なら一意索引 `revenue_schedule_basis_once` が、受注の明細と案件の組なら保存と同じバッチの条件が、片方を断る。入口がもう一度実行して、断る理由を返す。

索引 `revenue_schedule_counterparty` は取引先から計上を引く。月の絞り込み、名前の検索、月ごとの合計は全ての版を読むが、4万件の版でそれぞれ約0.06秒、約0.11秒、約0.45秒なので、索引を持たない。

## 他のcontextへの公開

- `interface/queries/is-counterparty-referenced-by-revenue-schedules` は、取引先を相手にした計上があるかを答える。取引先を消す入口が使う。
- `interface/queries/is-project-referenced-by-revenue-schedules` は、案件を元にした計上があるかを答える。案件を消す入口が使う。

## 月別の仕訳案

`RevenueJournal` が版の差から月ごとの起票と取消を決め、`RevenueScheduleRepository` が `JournalDrafts` の文を計上の版と同じバッチに置く。自動起票した月は出所の版と仕訳識別子を `journal_links` に持つ。利用者の入力と売上一覧には含めない。月を予定に戻した後も結び付きを保持し、逆仕訳の計上前に再度起票しない。

## 検証

版の形と月の変え方は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物、一覧の計算、絞り込み、月ごとの合計、二重の計上、索引の使い方は `infrastructure/repositories` の隣のローカルD1の試験で確かめる。権限、元の記録、受注の明細と案件の同時の計上、会社の日付の境目、監査、再送、同時の訂正、取引先と案件の削除は `apps/web/src/routes/accounting.revenue-schedules.d1.test.ts`、行のあるDBへの移行は `apps/web/src/api/http/accounting/revenue-schedules-migration.d1.test.ts` で確かめる。
