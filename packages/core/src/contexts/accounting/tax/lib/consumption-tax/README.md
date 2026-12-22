# 消費税

明細と日付から規則の版を選び、税額と控除額を計算する。登録履歴の取得や課税区分の判断は呼び出し側が担う。

公開する計算は `InvoiceTaxCalculator.calculateInvoiceTax`、`TaxRateResolver.resolveTaxRate`、`TaxDeductionCalculator.determineDeduction`。規則を改めるときは適用期間と版を追加し、境界日の結果を同じディレクトリの単体テストで確認する。

このディレクトリ内の実装は外側の台帳、永続化、HTTP に依存しない。テストはリポジトリのルートで `pnpm --dir apps/web exec vitest run accounting/tax/lib/consumption-tax` を実行する。
