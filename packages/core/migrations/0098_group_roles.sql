-- グループに付けたロールと、アカウントに効くロールを一つにまとめて読むviewを加える。行はまだ無いので、だれの権限も変わらない。
-- 対象を限ったロールはグループには付けないので、対象の列は持たない。
CREATE TABLE system_group_role_bindings (
  id TEXT PRIMARY KEY NOT NULL,
  group_id TEXT NOT NULL CHECK (length(group_id) BETWEEN 1 AND 128),
  role_id TEXT NOT NULL
    REFERENCES system_iam_roles (id) ON DELETE RESTRICT,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
    CHECK (revoked_at IS NULL OR revoked_at >= created_at),
  CHECK (length(id) = 36 AND id NOT GLOB '*[^0-9a-f-]*' AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND length(replace(id, '-', '')) = 32 AND substr(id, 15, 1) GLOB '[1-8]' AND substr(id, 20, 1) GLOB '[89ab]')
);
--> statement-breakpoint
CREATE UNIQUE INDEX system_group_role_bindings_active_uniq
  ON system_group_role_bindings (group_id, role_id)
  WHERE revoked_at IS NULL;
--> statement-breakpoint
CREATE INDEX system_group_role_bindings_group_idx
  ON system_group_role_bindings (group_id);
--> statement-breakpoint
CREATE INDEX system_group_role_bindings_role_idx
  ON system_group_role_bindings (role_id);
--> statement-breakpoint
CREATE TRIGGER system_group_role_bindings_monotonic_lifecycle
BEFORE UPDATE ON system_group_role_bindings
WHEN
  NEW.id IS NOT OLD.id
  OR NEW.group_id IS NOT OLD.group_id
  OR NEW.role_id IS NOT OLD.role_id
  OR NEW.created_at IS NOT OLD.created_at
  OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NOT OLD.revoked_at)
BEGIN
  SELECT RAISE(ABORT, 'group role binding lifecycle is not monotonic');
END;
--> statement-breakpoint
-- だれがどのグループの一員か。部署は、今日の所属の部署と、その上の部署すべてを数える。チームは自分のチームだけを数える。
-- 所属がチームのIDを指していても、持ち主が選んだ一員でなければ数えない。
-- 閉じた部署とチーム、退職した人は入らない。グループの表が違う導入先は、同じ名前と列のviewを自分の表の上に作る。
-- CROSS JOIN は、人から引いて部署やチームへ進む順を固定するために書く。
-- 上の部署のIDを json_each で行にするのは、一人につき一度だけたどるため。IN で書くと、DBが統計を取った後に、部署の表を全て読み、1行ごとにたどり直すことがある。
CREATE VIEW system_group_members AS
SELECT unit.id AS group_id, employee.account_id AS account_id
FROM company_employees AS employee
CROSS JOIN json_each((
  WITH RECURSIVE above (id) AS (
    SELECT assignment.unit_id
    FROM company_assignments AS assignment
    WHERE assignment.employee_id = employee.id
    UNION
    SELECT below.parent_id
    FROM above
    JOIN company_units AS below ON below.id = above.id
    WHERE below.parent_id IS NOT NULL
  )
  SELECT json_group_array(id) FROM above
)) AS belonging
CROSS JOIN company_units AS unit ON unit.id = belonging.value
WHERE employee.account_id IS NOT NULL
  AND employee.status IN ('active', 'leave')
  AND unit.membership = 'appointed' AND unit.archived_at IS NULL
UNION ALL
SELECT member.unit_id, member.account_id
FROM company_unit_members AS member
CROSS JOIN company_units AS unit ON unit.id = member.unit_id
WHERE unit.membership = 'chosen' AND unit.archived_at IS NULL;
--> statement-breakpoint
-- アカウントに効くロール。group_id が null の行は本人への割り当て、値のある行はそのグループから来たもの。
CREATE VIEW system_account_role_bindings AS
SELECT id, account_id, CAST(NULL AS TEXT) AS group_id, role_id, resource_type, resource_id, created_at, revoked_at
FROM system_role_bindings
UNION ALL
SELECT binding.id, member.account_id, member.group_id, binding.role_id,
  CAST(NULL AS TEXT), CAST(NULL AS TEXT), binding.created_at, binding.revoked_at
FROM system_group_members AS member
CROSS JOIN system_group_role_bindings AS binding ON binding.group_id = member.group_id;
