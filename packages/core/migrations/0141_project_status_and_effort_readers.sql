-- 状態で絞る案件の一覧が、全ての案件と工数の版を読まないように、案件の版だけの索引を持つ。
CREATE INDEX project_status ON project_revisions(json_extract(snapshot_json, '$.status'), record_id) WHERE json_extract(snapshot_json, '$.kind') = 'project';
--> statement-breakpoint
-- 全員の工数を読む権限を `project:read` から分ける。前から読めたロールの見え方を変えないように、一緒に付ける。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role_id, 'project:read:all' FROM system_iam_role_permissions WHERE permission_key = 'project:read';
