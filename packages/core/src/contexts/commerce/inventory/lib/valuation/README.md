# 在庫評価

品目の増減と対象期間から評価額を求める。入出庫の記録と品目ごとの明細の抽出は呼び出し側が担う。

公開する計算は `InventoryValuationCalculator.computeMovingAverage`、`InventoryValuationCalculator.computeTotalAverage`。規則を改めるときは適用期間と版を追加し、境界日の結果を同じディレクトリの単体テストで確認する。

このディレクトリ内の実装は外側の台帳、永続化、HTTP に依存しない。テストはリポジトリのルートで `pnpm --dir apps/web exec vitest run commerce/inventory/lib/valuation` を実行する。
