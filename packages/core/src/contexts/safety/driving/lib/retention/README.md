# 運転記録の保存期間

記録の種類と最後の記録日から保存する最後の日を返す。保存期間を定めていない記録には期限を返さない。

入口は drivingRecordRetainUntil。既存の版を変更せずに規則を追加し、施行日の前後をこのディレクトリの単体テストで確認する。

リポジトリのルートで `pnpm --dir apps/web exec vitest run safety/driving/lib/retention` を実行する。
