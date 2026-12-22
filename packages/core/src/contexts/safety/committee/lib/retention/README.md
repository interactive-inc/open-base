# 委員会議事録の保存期間

最後の記録日に適用する版から、保存する最後の日を返す。記録の削除は行わない。

入口は committeeMeetingRetainUntil。既存の版を変更せずに規則を追加し、施行日の前後をこのディレクトリの単体テストで確認する。

リポジトリのルートで `pnpm --dir apps/web exec vitest run safety/committee/lib/retention` を実行する。
