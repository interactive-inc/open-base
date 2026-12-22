# 監査の事実と開示

監査イベントの生成と復元、操作名と開示項目の検証を行います。閲覧者の認可や永続化は扱いません。

system-audit-action の `SYSTEM_AUDIT_ACTIONS`、`SYSTEM_AUDIT_ACTION_LABELS` を直接利用できます。

検証には `pnpm --dir apps/web exec vitest run system/audit/lib/events` を使います。
