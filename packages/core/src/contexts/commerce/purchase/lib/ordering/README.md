# 発注条件の確認

発注日、取引の類型、規模から適用する規則を選び、明示事項と支払期日を確認する。発注内容の登録や支払いは行わない。

入口は `PurchaseConditions.determinePurchaseRule`、`PurchaseConditions.checkPurchaseRule`、`PurchaseConditions.paymentLimitOn`。既存の版を変更せずに規則を追加し、施行日の前後をこのディレクトリの単体テストで確認する。

リポジトリのルートで `pnpm --dir apps/web exec vitest run commerce/purchase/lib/ordering` を実行する。
