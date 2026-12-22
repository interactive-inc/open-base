# 安全運転管理者の届出

指定日の選任基準と届出期限の目安を返す。選任の要否は判定しない。

入口は drivingManagerRuleOn、drivingManagerNoticeDueOn。既存の版を変更せずに規則を追加し、施行日の前後をこのディレクトリの単体テストで確認する。

リポジトリのルートで `pnpm --dir apps/web exec vitest run safety/driving/lib/manager` を実行する。
