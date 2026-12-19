# 期間台帳との接続

ResolveAccountEmployeeLink はアカウントと従業員の一意な対応を調べ、利用資格を再検査する。候補が複数、または判定不能の場合は本人と扱わない。

DBやHTTPの処理は持たず、必要な読み取りは型付きのポートから受け取る。検証はルートで `pnpm --dir apps/web exec vitest run packages/core/src/contexts/company/profiles/lib/workforce` を実行する。
