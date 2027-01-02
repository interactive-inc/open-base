# 購買と外注

購買の依頼から発注、受領、検収、支払の事実までを版で所有する。支払の承認は `procurement/payment-request`、帳簿は `ledger/journal`、在庫の数は `inventory/inventory` が持つ。

## 明細が指す記録

- 明細は、費用を負担する案件と部門、在庫の品目、税の区分を指せる。新しく指した識別子だけを入口が持ち主の公開操作で確かめ、真偽を渡す。
- 取引先に示した後は、`corrected` の版で案件、部門、税の区分だけを付け替えられる。明示事項のハッシュには入れない。品目は、受け入れた数と入庫を照らすので変えない。

## 仕訳の下書き

`domain/services/purchase-journal.service` が、検収に合格した分と今回払った分を、案件と部門ごとの行に分ける。`PurchaseRepository.save` が `ledger/journal` の `journal-drafts` で、版の追記と同じバッチに並べる。科目は入口が `PURCHASE_JOURNAL_ACCOUNTS` から読んで渡し、設定が無ければ作らない。

科目の設定に仮払消費税があれば、`ledger/journal` の `journal-drafts` が控除できる税額を分ける。税の計算は台帳に任せ、購買は税の公開操作を呼ばない。

元の記録は、検収が `purchase`、支払が `purchase_payment`。一つの元の記録から作れる仕訳は一つなので、分けた検収と支払は識別子に回の番号を付ける。

## 集計用の表

最新の版の明細は、`_cost_allocations.sql` のtriggerが `purchase_lines` に置く。受け入れた数は検査に合格した受領だけを数える。

## 他のcontextへの公開

- `interface/queries/read-project-purchase-totals` は、案件ごとの依頼中、発注済み、受け入れた額を返す。採算が使う。
- `interface/queries/read-purchase-received-items` は、在庫の品目ごとに受け入れた数を返す。入庫の入口が使う。
- `interface/queries/is-project-referenced-by-purchases` と `is-inventory-item-referenced-by-purchases` は、どれかの版が指すかを答える。案件と品目を消す入口が使う。

## 検証

発注から検収、支払、仕訳の下書き、入庫の上限、削除の拒否までは `apps/web/tests/accounting/cost-allocations.d1.test.ts`、法定の項目と承認は `apps/web/src/routes/commerce.purchases.d1.test.ts`、行のあるDBへの移行は `apps/web/src/api/http/accounting/cost-allocations-migration.d1.test.ts` で確かめる。
