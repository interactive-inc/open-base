-- 分類した版と全ての付け先の閲覧を要する版だけを索引に載せる。本文は従来の保存先だけに置く。
CREATE INDEX file_revisions_folder ON file_revisions(json_extract(snapshot_json, '$.folder'), record_id, revision)
  WHERE json_extract(snapshot_json, '$.folder') IS NOT NULL;
--> statement-breakpoint
CREATE INDEX file_revisions_restricted ON file_revisions(record_id, revision)
  WHERE json_extract(snapshot_json, '$.visibility') = 'all';
