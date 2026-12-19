-- 年末調整は源泉徴収の手続きで、このリポジトリの対象外。
-- 権限を判定する箇所も所有する業務も無く、初期の付与だけが残っていたので取り除く。
DELETE FROM system_iam_role_permissions
WHERE permission_key IN ('year_end_adjustment:manage', 'year_end_adjustment:read:all');
