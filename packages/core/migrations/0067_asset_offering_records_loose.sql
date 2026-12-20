-- 施設予約、備品と施設、ソフトウェアの契約と割当、社用車、商品・サービスを、低い危険度の記録として訂正と削除をできるようにする。
-- 版の上書きは引き続き拒否する。消したことは監査イベントに残す。予約の重なり、席数、登録番号の重なりは引き続き確かめる。
DROP TRIGGER booking_catalog_no_delete;
--> statement-breakpoint
-- 予約は開始の後も版を足して直せるので、重なりは版によらず、他の予約の最新の版が予約中のものと比べる。
DROP TRIGGER booking_overlap;
--> statement-breakpoint
CREATE TRIGGER booking_overlap BEFORE INSERT ON booking_catalog_revisions
WHEN json_extract(NEW.snapshot_json,'$.status')='reserved' AND EXISTS(
SELECT 1 FROM booking_catalog_revisions b
WHERE b.record_id!=NEW.record_id
AND json_extract(b.snapshot_json,'$.facility_id')=json_extract(NEW.snapshot_json,'$.facility_id')
AND b.revision=(SELECT max(c.revision) FROM booking_catalog_revisions c WHERE c.record_id=b.record_id)
AND json_extract(b.snapshot_json,'$.status')='reserved'
AND json_extract(b.snapshot_json,'$.ends_at')>json_extract(NEW.snapshot_json,'$.starts_at')
AND json_extract(b.snapshot_json,'$.starts_at')<json_extract(NEW.snapshot_json,'$.ends_at')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
DROP TRIGGER equipment_catalog_no_delete;
--> statement-breakpoint
DROP TRIGGER license_no_delete;
--> statement-breakpoint
CREATE TRIGGER license_no_delete BEFORE DELETE ON license_revisions
WHEN EXISTS (
  SELECT 1 FROM license_assignment_revisions assignment
  WHERE json_extract(assignment.snapshot_json, '$.license_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:license_referenced'); END;
--> statement-breakpoint
DROP TRIGGER license_assignment_no_delete;
--> statement-breakpoint
DROP TRIGGER offering_catalog_no_delete;
--> statement-breakpoint
-- 社用車の版は理由を省けるように、理由の有無を版の番号で決める制約を外して作り直す。
CREATE TABLE vehicle_revisions_next (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (coalesce(json_extract(snapshot_json, '$.id') IS record_id, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.expected_revision') IS revision - 1, 0)),
  CHECK (json_type(snapshot_json, '$.reason') = 'null' OR coalesce(typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000, 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.registration_number')) = 'text' AND length(json_extract(snapshot_json, '$.registration_number')) BETWEEN 1 AND 32, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.kind') IN ('automobile', 'large_motorcycle', 'standard_motorcycle', 'moped'), 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 200, 0)),
  CHECK (coalesce(json_type(snapshot_json, '$.capacity') = 'integer' AND json_extract(snapshot_json, '$.capacity') BETWEEN 1 AND 200, 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.home_base')) = 'text' AND length(json_extract(snapshot_json, '$.home_base')) BETWEEN 1 AND 200, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.holding') IN ('owned', 'leased', 'other'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.holding') = 'owned' OR json_type(snapshot_json, '$.holding_reference') = 'text', 0)),
  CHECK (json_type(snapshot_json, '$.holding_reference') = 'null' OR coalesce(typeof(json_extract(snapshot_json, '$.holding_reference')) = 'text' AND length(json_extract(snapshot_json, '$.holding_reference')) BETWEEN 1 AND 128, 0)),
  CHECK (json_type(snapshot_json, '$.inspection_expires_on') = 'null' OR coalesce(date(json_extract(snapshot_json, '$.inspection_expires_on')) IS json_extract(snapshot_json, '$.inspection_expires_on'), 0)),
  CHECK (json_type(snapshot_json, '$.compulsory_insurance_expires_on') = 'null' OR coalesce(date(json_extract(snapshot_json, '$.compulsory_insurance_expires_on')) IS json_extract(snapshot_json, '$.compulsory_insurance_expires_on'), 0)),
  CHECK (json_type(snapshot_json, '$.voluntary_insurance_expires_on') = 'null' OR coalesce(date(json_extract(snapshot_json, '$.voluntary_insurance_expires_on')) IS json_extract(snapshot_json, '$.voluntary_insurance_expires_on'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('in_service', 'out_of_service', 'disposed'), 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.effective_on')) IS json_extract(snapshot_json, '$.effective_on'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') != 'disposed', 0))
);
--> statement-breakpoint
INSERT INTO vehicle_revisions_next
SELECT record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json
FROM vehicle_revisions;
--> statement-breakpoint
DROP TABLE vehicle_revisions;
--> statement-breakpoint
ALTER TABLE vehicle_revisions_next RENAME TO vehicle_revisions;
--> statement-breakpoint
CREATE INDEX vehicle_registration_number
ON vehicle_revisions(json_extract(snapshot_json, '$.registration_number'));
--> statement-breakpoint
-- 手放していない車両どうしで、最新の版の登録番号を重ねない。
CREATE TRIGGER vehicle_registration_unique BEFORE INSERT ON vehicle_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') != 'disposed' AND EXISTS (
  SELECT 1 FROM vehicle_revisions other
  WHERE other.record_id != NEW.record_id
    AND json_extract(other.snapshot_json, '$.registration_number') = json_extract(NEW.snapshot_json, '$.registration_number')
    AND json_extract(other.snapshot_json, '$.status') != 'disposed'
    AND other.revision = (SELECT max(revision) FROM vehicle_revisions latest WHERE latest.record_id = other.record_id)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:vehicle_registration_in_use'); END;
--> statement-breakpoint
CREATE TRIGGER vehicle_revision_append BEFORE INSERT ON vehicle_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM vehicle_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR EXISTS (
    SELECT 1 FROM vehicle_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND (json_extract(previous.snapshot_json, '$.status') = 'disposed'
        OR json_extract(previous.snapshot_json, '$.kind') IS NOT json_extract(NEW.snapshot_json, '$.kind'))
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER vehicle_no_update BEFORE UPDATE ON vehicle_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
