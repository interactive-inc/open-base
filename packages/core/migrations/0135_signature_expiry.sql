-- 署名を待つ記録を期限の順に読む一覧が、全ての版を読まないように、準備と送付の版だけの索引を持つ。
CREATE INDEX signature_expiry ON signature_revisions(json_extract(snapshot_json, '$.expires_on'), record_id) WHERE json_extract(snapshot_json, '$.status') IN ('prepared', 'sent');
