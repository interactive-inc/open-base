-- 指定した周知だけが対象者を持つ。過去の周知は対象者が不明なので補わない。
ALTER TABLE regulation_events ADD COLUMN target_employee_ids_json TEXT
  CHECK (target_employee_ids_json IS NULL OR (
    kind = 'notified' AND json_valid(target_employee_ids_json)
    AND json_type(target_employee_ids_json) = 'array'
    AND json_array_length(target_employee_ids_json) BETWEEN 1 AND 1000
  ));
--> statement-breakpoint
CREATE TRIGGER regulation_notice_audience BEFORE INSERT ON regulation_events
WHEN NEW.target_employee_ids_json IS NOT NULL AND (
  SELECT count(DISTINCT value) FROM json_each(NEW.target_employee_ids_json)
  WHERE type = 'text' AND length(value) BETWEEN 1 AND 128
) <> json_array_length(NEW.target_employee_ids_json)
BEGIN SELECT raise(ABORT, 'regulation_event_rejected:audience'); END;
--> statement-breakpoint
ALTER TABLE regulation_events ADD COLUMN document_json TEXT
  CHECK (document_json IS NULL OR (
    kind IN ('filed', 'consulted') AND json_valid(document_json)
    AND json_type(document_json) = 'object'
    AND json_type(document_json, '$.attachment_id') IS 'text'
    AND json_type(document_json, '$.sha256') IS 'text'
    AND json_type(document_json, '$.file_name') IS 'text'
    AND json_type(document_json, '$.content_type') IS 'text'
    AND json_type(document_json, '$.byte_size') IS 'integer'
  ));
