-- 入口をつないだ業務の権限を、初期の管理者のロールに付ける。root は managed で後から変更できないため、ほかの業務と
-- 同じく直接含める。健康の情報の権限は担当者の指定だけを扱い、健康の記録は root にも読ませない。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["vehicle:read","vehicle:write","inventory:read","inventory:write","inventory:movement","inventory:stocktake","driving:read","driving:read:all","driving:write","committee:read","committee:write","accident:read","accident:write","health:designation:read","health:designation:write"]') permission
WHERE role.key = 'company:root';
