# 減価償却

取得条件と事業年度、前回の償却結果から適用する規則と償却額を求める。台帳の取得、承認と仕訳の登録は行わない。

公開する計算は `FixedAssetRuleResolver.resolveFixedAssetRule`、`DepreciationCalculator.computeDepreciation`、`DepreciationCalculator.projectDepreciation`、`SmallAssetCap.checkSmeCap`。規則を改めるときは適用期間と版を追加し、境界日の結果を同じディレクトリの単体テストで確認する。

このディレクトリ内の実装は外側の台帳、永続化、HTTP に依存しない。テストはリポジトリのルートで `pnpm --dir apps/web exec vitest run accounting/fixed-asset/lib/depreciation` を実行する。
