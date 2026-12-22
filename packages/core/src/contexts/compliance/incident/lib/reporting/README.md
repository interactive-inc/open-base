# 事故の報告期限

発見日と報告履歴を使い、報告期限と未了の期限を返す。報告の要否は判定しない。

`new IncidentDeadlines({ incident, reports, gdprApplies, dateOf })` で期限を求め、`open()` で未了の期限を取り出す。既存の版を変更せずに規則を追加し、施行日の前後をこのディレクトリの単体テストで確認する。

リポジトリのルートで `pnpm --dir apps/web exec vitest run compliance/incident/lib/reporting` を実行する。
