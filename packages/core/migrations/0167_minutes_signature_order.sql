-- 署名の検証が同時刻でも、復元後に前後を取り違えないよう、保存順を明示した主キーにする。
DROP TRIGGER resolution_minutes_signed;
--> statement-breakpoint
CREATE TABLE resolution_signatures_ordered (
  sequence INTEGER PRIMARY KEY,
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision = 1),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  UNIQUE (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (length(json_extract(snapshot_json, '$.meeting_id')) = 36),
  CHECK (json_type(snapshot_json, '$.minutes_revision') = 'integer'),
  CHECK (length(json_extract(snapshot_json, '$.attendee_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.method') IN ('signature', 'name_and_seal', 'electronic_signature')),
  CHECK (length(json_extract(snapshot_json, '$.verification.attachment_id')) = 36 AND length(json_extract(snapshot_json, '$.verification.sha256')) = 64),
  CHECK (json_extract(snapshot_json, '$.verification.outcome') IN ('verified', 'failed')),
  CHECK (typeof(json_extract(snapshot_json, '$.verification.verifier')) = 'text' AND length(json_extract(snapshot_json, '$.verification.verifier')) BETWEEN 1 AND 200),
  CHECK (typeof(json_extract(snapshot_json, '$.verification.verified_at')) = 'text')
);
--> statement-breakpoint
INSERT INTO resolution_signatures_ordered(sequence,record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
SELECT rowid,record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json
FROM resolution_minutes_signatures;
--> statement-breakpoint
DROP TABLE resolution_minutes_signatures;
--> statement-breakpoint
ALTER TABLE resolution_signatures_ordered RENAME TO resolution_minutes_signatures;
--> statement-breakpoint
CREATE INDEX resolution_signature_meeting ON resolution_minutes_signatures(json_extract(snapshot_json, '$.meeting_id'));
--> statement-breakpoint
CREATE TRIGGER resolution_signature_no_update BEFORE UPDATE ON resolution_minutes_signatures
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_signature_no_delete BEFORE DELETE ON resolution_minutes_signatures
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_signature_target BEFORE INSERT ON resolution_minutes_signatures
WHEN NOT EXISTS (
  SELECT 1 FROM resolution_minutes_revisions minutes, resolution_meeting_revisions meeting, json_each(meeting.snapshot_json, '$.attendees') attendee
  WHERE minutes.record_id = json_extract(NEW.snapshot_json, '$.meeting_id')
    AND minutes.revision = json_extract(NEW.snapshot_json, '$.minutes_revision')
    AND minutes.revision = (SELECT max(revision) FROM resolution_minutes_revisions WHERE record_id = minutes.record_id)
    AND json_extract(minutes.snapshot_json, '$.status') = 'draft'
    AND meeting.record_id = minutes.record_id
    AND meeting.revision = json_extract(minutes.snapshot_json, '$.meeting_revision')
    AND json_extract(attendee.value, '$.id') = json_extract(NEW.snapshot_json, '$.attendee_id')
    AND json_extract(attendee.value, '$.kind') IN ('director', 'auditor')
    AND (json_extract(minutes.snapshot_json, '$.form') = 'electronic') = (json_extract(NEW.snapshot_json, '$.method') = 'electronic_signature')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_signature_target_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_minutes_signed BEFORE INSERT ON resolution_minutes_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'confirmed' AND EXISTS (
  SELECT 1 FROM resolution_meeting_revisions meeting, json_each(meeting.snapshot_json, '$.attendees') attendee
  WHERE meeting.record_id = NEW.record_id
    AND meeting.revision = json_extract(NEW.snapshot_json, '$.meeting_revision')
    AND json_extract(meeting.snapshot_json, '$.body') IN ('board', 'audit_board')
    AND json_extract(attendee.value, '$.kind') IN ('director', 'auditor')
    AND coalesce((
      SELECT json_extract(signature.snapshot_json, '$.verification.outcome') FROM resolution_minutes_signatures signature
      WHERE json_extract(signature.snapshot_json, '$.meeting_id') = NEW.record_id
        AND json_extract(signature.snapshot_json, '$.minutes_revision') = NEW.revision - 1
        AND json_extract(signature.snapshot_json, '$.attendee_id') = json_extract(attendee.value, '$.id')
      ORDER BY signature.sequence DESC LIMIT 1
    ), '') IS NOT 'verified'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_minutes_signatures_missing'); END;
