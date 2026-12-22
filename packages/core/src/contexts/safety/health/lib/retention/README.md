# 健康記録の保存期間

記録の種類と最後の記録日から保存期限を、健診の種類と日付から意見聴取の目安を返す。記録の消去は行わない。

入口は healthRetainUntil、isHealthRetentionOver、checkupOpinionDueOn。既存の版を変更せずに規則を追加し、施行日の前後をこのディレクトリの単体テストで確認する。

リポジトリのルートで `pnpm --dir apps/web exec vitest run safety/health/lib/retention` を実行する。
