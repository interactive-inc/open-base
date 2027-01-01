-- 任意の点検用。認証時の権限を残し、過去の記録や実行結果には現在の権限を補わない。
ALTER TABLE system_operation_controls ADD COLUMN authority_json TEXT
  CHECK(authority_json IS NULL OR (
    phase IN ('authorized','denied') AND actor_account_id IS NOT NULL
    AND json_valid(authority_json) AND json_type(authority_json)='object'
    AND json_extract(authority_json,'$.version') IS 1
    AND json_type(authority_json,'$.permissions') IS 'array'
    AND json_type(authority_json,'$.scoped') IS 'array'
  ));
