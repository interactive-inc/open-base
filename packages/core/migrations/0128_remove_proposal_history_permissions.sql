-- 提案の履歴だけを読む道を無くし、申請の前の版は申請と同じ決まりで読む。
-- 権限を判定する箇所が無くなり、ロールに付いた行だけが残るので取り除く。
DELETE FROM system_iam_role_permissions
WHERE permission_key IN ('system:procedure:read', 'system:procedure:read:all');
