CREATE TABLE announcement_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (json_extract(snapshot_json, '$.status') IN ('draft', 'published', 'withdrawn')),
  CHECK (json_extract(snapshot_json, '$.change.type') IN ('drafted', 'revised', 'published', 'amended', 'withdrawn')),
  CHECK ((json_extract(snapshot_json, '$.change.type') IN ('drafted', 'revised')) = (json_extract(snapshot_json, '$.status') = 'draft')),
  CHECK ((json_extract(snapshot_json, '$.change.type') IN ('published', 'amended')) = (json_extract(snapshot_json, '$.status') = 'published')),
  CHECK ((revision = 1) = (json_extract(snapshot_json, '$.change.type') = 'drafted')),
  CHECK (typeof(json_extract(snapshot_json, '$.title')) = 'text' AND length(json_extract(snapshot_json, '$.title')) BETWEEN 1 AND 200),
  CHECK (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) BETWEEN 1 AND 10000),
  CHECK (json_extract(snapshot_json, '$.audience.type') IN ('all', 'organization_units', 'employees')),
  CHECK (json_extract(snapshot_json, '$.requires_acknowledgment') IN (0, 1)),
  CHECK (json_extract(snapshot_json, '$.ends_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (
    (json_extract(snapshot_json, '$.published_on') IS NULL) = (json_extract(snapshot_json, '$.recipients') IS NULL)
    AND (json_extract(snapshot_json, '$.published_on') IS NULL) = (json_extract(snapshot_json, '$.content_revision') IS NULL)
  ),
  CHECK (json_extract(snapshot_json, '$.status') = 'draft' OR json_extract(snapshot_json, '$.change.type') = 'withdrawn' OR json_extract(snapshot_json, '$.published_on') IS NOT NULL),
  CHECK (json_extract(snapshot_json, '$.status') != 'draft' OR json_extract(snapshot_json, '$.published_on') IS NULL),
  CHECK (json_extract(snapshot_json, '$.published_on') IS NULL OR (
    json_extract(snapshot_json, '$.published_on') <= json_extract(snapshot_json, '$.ends_on')
    AND json_type(snapshot_json, '$.recipients') = 'array'
    AND json_array_length(snapshot_json, '$.recipients') BETWEEN 1 AND 1000
    AND typeof(json_extract(snapshot_json, '$.content_revision')) = 'integer'
    AND json_extract(snapshot_json, '$.content_revision') BETWEEN 1 AND revision
  )),
  CHECK (json_extract(snapshot_json, '$.change.type') != 'published' OR json_extract(snapshot_json, '$.content_revision') IS revision)
);
--> statement-breakpoint
CREATE TABLE announcement_acknowledgments (
  announcement_id TEXT NOT NULL,
  content_revision INTEGER NOT NULL,
  employee_id TEXT NOT NULL CHECK (length(employee_id) = 36),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  acknowledged_at TEXT NOT NULL,
  PRIMARY KEY (announcement_id, content_revision, employee_id),
  UNIQUE (actor_account_id, idempotency_key),
  FOREIGN KEY (announcement_id, content_revision) REFERENCES announcement_revisions(record_id, revision)
);
--> statement-breakpoint
CREATE TABLE announcement_reminders (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  announcement_id TEXT NOT NULL,
  content_revision INTEGER NOT NULL,
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  sent_at TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 1000),
  recipients_json TEXT NOT NULL CHECK (
    json_valid(recipients_json) AND json_type(recipients_json) = 'array'
    AND json_array_length(recipients_json) BETWEEN 1 AND 1000
  ),
  UNIQUE (actor_account_id, idempotency_key),
  FOREIGN KEY (announcement_id, content_revision) REFERENCES announcement_revisions(record_id, revision)
);
--> statement-breakpoint
CREATE INDEX announcement_ends_on ON announcement_revisions(json_extract(snapshot_json, '$.ends_on'));
--> statement-breakpoint
CREATE INDEX announcement_reminder_announcement ON announcement_reminders(announcement_id);
--> statement-breakpoint
CREATE TRIGGER announcement_append BEFORE INSERT ON announcement_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM announcement_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_withdrawn_final BEFORE INSERT ON announcement_revisions
WHEN EXISTS (
  SELECT 1 FROM announcement_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'withdrawn'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:announcement_withdrawn'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_transition BEFORE INSERT ON announcement_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM announcement_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND (
      json_extract(NEW.snapshot_json, '$.change.type') = 'withdrawn'
      OR (json_extract(previous.snapshot_json, '$.status') = 'draft'
        AND json_extract(NEW.snapshot_json, '$.change.type') IN ('revised', 'published'))
      OR (json_extract(previous.snapshot_json, '$.status') = 'published'
        AND json_extract(NEW.snapshot_json, '$.change.type') = 'amended')
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:announcement_transition'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_published_fixed BEFORE INSERT ON announcement_revisions
WHEN EXISTS (
  SELECT 1 FROM announcement_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.status') = 'published'
    AND (
      json_extract(previous.snapshot_json, '$.audience') IS NOT json_extract(NEW.snapshot_json, '$.audience')
      OR json_extract(previous.snapshot_json, '$.requires_acknowledgment') IS NOT json_extract(NEW.snapshot_json, '$.requires_acknowledgment')
      OR json_extract(previous.snapshot_json, '$.published_on') IS NOT json_extract(NEW.snapshot_json, '$.published_on')
      OR json_extract(previous.snapshot_json, '$.recipients') IS NOT json_extract(NEW.snapshot_json, '$.recipients')
      OR json_extract(NEW.snapshot_json, '$.content_revision') IS NOT CASE
        WHEN json_extract(NEW.snapshot_json, '$.change.type') = 'amended' AND (
          json_extract(previous.snapshot_json, '$.title') IS NOT json_extract(NEW.snapshot_json, '$.title')
          OR json_extract(previous.snapshot_json, '$.body') IS NOT json_extract(NEW.snapshot_json, '$.body')
        ) THEN NEW.revision
        ELSE json_extract(previous.snapshot_json, '$.content_revision') END
      OR (json_extract(NEW.snapshot_json, '$.change.type') = 'withdrawn' AND (
        json_extract(previous.snapshot_json, '$.title') IS NOT json_extract(NEW.snapshot_json, '$.title')
        OR json_extract(previous.snapshot_json, '$.body') IS NOT json_extract(NEW.snapshot_json, '$.body')
        OR json_extract(previous.snapshot_json, '$.ends_on') IS NOT json_extract(NEW.snapshot_json, '$.ends_on')
      ))
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:announcement_published_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_draft_unpublished BEFORE INSERT ON announcement_revisions
WHEN json_extract(NEW.snapshot_json, '$.change.type') = 'withdrawn' AND EXISTS (
  SELECT 1 FROM announcement_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.status') = 'draft'
    AND json_extract(NEW.snapshot_json, '$.published_on') IS NOT NULL
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:announcement_transition'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_revision_no_update BEFORE UPDATE ON announcement_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_revision_no_delete BEFORE DELETE ON announcement_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_acknowledgment_current BEFORE INSERT ON announcement_acknowledgments
WHEN NOT EXISTS (
  SELECT 1 FROM announcement_revisions head
  WHERE head.record_id = NEW.announcement_id
    AND head.revision = (SELECT max(revision) FROM announcement_revisions x WHERE x.record_id = NEW.announcement_id)
    AND json_extract(head.snapshot_json, '$.status') = 'published'
    AND json_extract(head.snapshot_json, '$.requires_acknowledgment') = 1
    AND json_extract(head.snapshot_json, '$.content_revision') = NEW.content_revision
    AND EXISTS (
      SELECT 1 FROM json_each(head.snapshot_json, '$.recipients') recipient
      WHERE json_extract(recipient.value, '$.employee_id') = NEW.employee_id
    )
)
BEGIN SELECT raise(ABORT, 'announcement_acknowledgment_rejected'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_acknowledgment_no_update BEFORE UPDATE ON announcement_acknowledgments
BEGIN SELECT raise(ABORT, 'announcement_acknowledgment_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_acknowledgment_no_delete BEFORE DELETE ON announcement_acknowledgments
BEGIN SELECT raise(ABORT, 'announcement_acknowledgment_retained'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_reminder_current BEFORE INSERT ON announcement_reminders
WHEN NOT EXISTS (
  SELECT 1 FROM announcement_revisions head
  WHERE head.record_id = NEW.announcement_id
    AND head.revision = (SELECT max(revision) FROM announcement_revisions x WHERE x.record_id = NEW.announcement_id)
    AND json_extract(head.snapshot_json, '$.status') = 'published'
    AND json_extract(head.snapshot_json, '$.requires_acknowledgment') = 1
    AND json_extract(head.snapshot_json, '$.content_revision') = NEW.content_revision
)
BEGIN SELECT raise(ABORT, 'announcement_reminder_rejected'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_reminder_no_update BEFORE UPDATE ON announcement_reminders
BEGIN SELECT raise(ABORT, 'announcement_reminder_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_reminder_no_delete BEFORE DELETE ON announcement_reminders
BEGIN SELECT raise(ABORT, 'announcement_reminder_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (
  SELECT 'announcement:read' AS permission_key
  UNION ALL SELECT 'announcement:acknowledge'
  UNION ALL SELECT 'announcement:write'
)
WHERE key = 'company:root';
