-- 未設定のアプリは、これまでどおり権限の名前だけを扱う。
ALTER TABLE system_applications ADD COLUMN access_json TEXT
  CHECK (access_json IS NULL OR (json_valid(access_json) AND json_type(access_json) = 'object'));
