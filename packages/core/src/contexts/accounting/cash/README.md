# 自社の口座と資金の見通し

自社がお金を置く所、人が確かめた残高、動いた事実の三つの記録と、それを合わせる計算を所有する。銀行への接続、送金、明細の取り込みは持たない。説明は `.docs/features/accounting/own-accounts.md` にある。

## 版と記録

- `cash_account_revisions`、`cash_balance_revisions`、`cash_movement_revisions` に版を追記する。口座は閉じ、残高と入出金は取り消す。どれも消さない。
- 口座の番号は下4桁だけを持つ。全体は入力の形で断る。
- 口座の種類と通貨、残高の口座と日、入出金の口座は、最初の版から変えない。
- 同じ口座の同じ日の残高が一つであることと、一つの支払依頼の出金の合計が承認した額に収まることは、複数の記録にまたがる決まりなので、保存の前に確かめ、同じ条件を `batchGuard` で版と同じバッチでも確かめる。最初の版では、口座が使用中であることも同じように確かめる。

## 計算

- `ReconcileCashService` は、隣り合う残高の差を、間の入出金の合計と比べる。残高は一日の終わりの額なので、前の残高の日の入出金は数えない。
- `ForecastCashService` は、最後の残高から期日ごとの残高を求める。足りなくなることに早く気づくための計算なので、不確かな入金は数えず、不確かな支払は数える。数えなかったものは必ず返す。
- どちらの結果も保存しない。元の記録が直れば、次に読むときに変わる。

## ほかの境界の事実

請求書と支払依頼を、ここは import しない。`ReadCashForecast` は読む手段を入口から受け取り、入口は、読む人に権限があるときだけ `accounting/invoice` の `ReadOutstandingInvoices` と `accounting/payment-request` の `ReadUnpaidPaymentRequests` を渡す。払った額を持つのはこの境界なので、支払依頼の側へは依頼ごとの払った額を渡し、残りのあるものだけを読む。入出金が支払依頼を指すときは、承認した額を入口が `ReadApprovedPaymentRequest` で読んで渡す。

## 閲覧と監査

保存と閲覧を、対象 `cash_account`、`cash_balance`、`cash_movement` の監査に、識別子と版だけで残す。照合と見通しも、計算に使った記録を残す。額、名前、検索語は残さない。

## 検証

計算は `domain/services` の隣の単体試験、記録、訂正、取消、上限、権限、監査は `apps/web/src/routes/accounting.cash.d1.test.ts` で確かめる。
