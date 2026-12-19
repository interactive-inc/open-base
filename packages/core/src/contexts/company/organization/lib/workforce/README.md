# 期間台帳との接続

組織の期間、所属、判断資格を復元し、変更を検査する。組織の読み取りには ReadOrganizationWorkforceState、期間の投影には projectOrganizationUnitSnapshot を使う。

DBやHTTPの処理は持たず、必要な読み取りは型付きのポートから受け取る。検証はルートで `pnpm --dir apps/web exec vitest run packages/core/src/contexts/company/organization/lib/workforce` を実行する。
