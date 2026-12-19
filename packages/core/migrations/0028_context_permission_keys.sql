-- 権限のキーを、所有する業務contextの名前へそろえる（decision 004）。`:` の後ろの操作は変えない。
-- 付与済みのロールの行は、同じ行のままキーだけを書き換える。同じロールに新しいキーが既にあれば、旧いキーの行を除いてから書き換える。
-- 判定する箇所の無い旧来のキーのうち、新しい接頭辞を持つもの（document:、review:）と、改名する接頭辞に残るもの（asset:）は先に取り除く。
-- 残すと、後から同じ名前の権限を加えたときに、別の意味で付与された行がその権限を与えてしまう。
DELETE FROM system_iam_role_permissions
WHERE permission_key IN ('asset:manage', 'document:manage', 'document:read:all', 'review:administer');
--> statement-breakpoint
DELETE FROM system_iam_role_permissions
WHERE permission_key IN ('apps:read', 'apps:write', 'apps:design', 'apps:publish', 'apps:manage')
  AND EXISTS (
    SELECT 1 FROM system_iam_role_permissions AS current
    WHERE current.role_id = system_iam_role_permissions.role_id
      AND current.permission_key = 'collection:' || substr(system_iam_role_permissions.permission_key, 6)
  );
--> statement-breakpoint
UPDATE system_iam_role_permissions
SET permission_key = 'collection:' || substr(permission_key, 6)
WHERE permission_key IN ('apps:read', 'apps:write', 'apps:design', 'apps:publish', 'apps:manage');
--> statement-breakpoint
DELETE FROM system_iam_role_permissions
WHERE permission_key IN ('asset:read', 'asset:write')
  AND EXISTS (
    SELECT 1 FROM system_iam_role_permissions AS current
    WHERE current.role_id = system_iam_role_permissions.role_id
      AND current.permission_key = 'equipment:' || substr(system_iam_role_permissions.permission_key, 7)
  );
--> statement-breakpoint
UPDATE system_iam_role_permissions
SET permission_key = 'equipment:' || substr(permission_key, 7)
WHERE permission_key IN ('asset:read', 'asset:write');
--> statement-breakpoint
DELETE FROM system_iam_role_permissions
WHERE permission_key IN ('article:read', 'article:write', 'article:verify')
  AND EXISTS (
    SELECT 1 FROM system_iam_role_permissions AS current
    WHERE current.role_id = system_iam_role_permissions.role_id
      AND current.permission_key = 'document:' || substr(system_iam_role_permissions.permission_key, 9)
  );
--> statement-breakpoint
UPDATE system_iam_role_permissions
SET permission_key = 'document:' || substr(permission_key, 9)
WHERE permission_key IN ('article:read', 'article:write', 'article:verify');
--> statement-breakpoint
DELETE FROM system_iam_role_permissions
WHERE permission_key IN ('customer:read', 'customer:write')
  AND EXISTS (
    SELECT 1 FROM system_iam_role_permissions AS current
    WHERE current.role_id = system_iam_role_permissions.role_id
      AND current.permission_key = 'counterparty:' || substr(system_iam_role_permissions.permission_key, 10)
  );
--> statement-breakpoint
UPDATE system_iam_role_permissions
SET permission_key = 'counterparty:' || substr(permission_key, 10)
WHERE permission_key IN ('customer:read', 'customer:write');
--> statement-breakpoint
DELETE FROM system_iam_role_permissions
WHERE permission_key IN ('performance_review:manage', 'performance_review:read', 'performance_review:read:all', 'performance_review:write', 'performance_review:decide')
  AND EXISTS (
    SELECT 1 FROM system_iam_role_permissions AS current
    WHERE current.role_id = system_iam_role_permissions.role_id
      AND current.permission_key = 'review:' || substr(system_iam_role_permissions.permission_key, 20)
  );
--> statement-breakpoint
UPDATE system_iam_role_permissions
SET permission_key = 'review:' || substr(permission_key, 20)
WHERE permission_key IN ('performance_review:manage', 'performance_review:read', 'performance_review:read:all', 'performance_review:write', 'performance_review:decide');
--> statement-breakpoint
DELETE FROM system_iam_role_permissions
WHERE permission_key IN ('response:read', 'response:write')
  AND EXISTS (
    SELECT 1 FROM system_iam_role_permissions AS current
    WHERE current.role_id = system_iam_role_permissions.role_id
      AND current.permission_key = 'survey_response:' || substr(system_iam_role_permissions.permission_key, 10)
  );
--> statement-breakpoint
UPDATE system_iam_role_permissions
SET permission_key = 'survey_response:' || substr(permission_key, 10)
WHERE permission_key IN ('response:read', 'response:write');
--> statement-breakpoint
DELETE FROM system_iam_role_permissions
WHERE permission_key IN ('client_project:read', 'client_project:write', 'client_project:record')
  AND EXISTS (
    SELECT 1 FROM system_iam_role_permissions AS current
    WHERE current.role_id = system_iam_role_permissions.role_id
      AND current.permission_key = 'project:' || substr(system_iam_role_permissions.permission_key, 16)
  );
--> statement-breakpoint
UPDATE system_iam_role_permissions
SET permission_key = 'project:' || substr(permission_key, 16)
WHERE permission_key IN ('client_project:read', 'client_project:write', 'client_project:record');
--> statement-breakpoint
DELETE FROM system_iam_role_permissions
WHERE permission_key IN ('work_execution:read', 'work_execution:manage', 'work_execution:record')
  AND EXISTS (
    SELECT 1 FROM system_iam_role_permissions AS current
    WHERE current.role_id = system_iam_role_permissions.role_id
      AND current.permission_key = 'routine:' || substr(system_iam_role_permissions.permission_key, 16)
  );
--> statement-breakpoint
UPDATE system_iam_role_permissions
SET permission_key = 'routine:' || substr(permission_key, 16)
WHERE permission_key IN ('work_execution:read', 'work_execution:manage', 'work_execution:record');
