-- 問い合わせの版が指すリードと商談で、問い合わせを引けるようにする。前からある版は何も指さない。
CREATE INDEX inquiry_lead ON inquiry_revisions(json_extract(snapshot_json, '$.lead_id')) WHERE json_extract(snapshot_json, '$.lead_id') IS NOT NULL;
--> statement-breakpoint
CREATE INDEX inquiry_opportunity ON inquiry_revisions(json_extract(snapshot_json, '$.opportunity_id')) WHERE json_extract(snapshot_json, '$.opportunity_id') IS NOT NULL;
--> statement-breakpoint
-- 終えた後に商談が生まれることがあるので、終了した問い合わせにも、終了のまま版を足せるようにする。
DROP TRIGGER inquiry_transition;
--> statement-breakpoint
CREATE TRIGGER inquiry_transition BEFORE INSERT ON inquiry_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM inquiry_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND (
      json_extract(previous.snapshot_json, '$.status') = json_extract(NEW.snapshot_json, '$.status')
      OR json_extract(previous.snapshot_json, '$.status') || '>' || json_extract(NEW.snapshot_json, '$.status') IN (
        'new>in_progress', 'new>waiting_on_customer', 'new>resolved', 'new>closed',
        'in_progress>waiting_on_customer', 'in_progress>resolved', 'in_progress>closed',
        'waiting_on_customer>in_progress', 'waiting_on_customer>resolved', 'waiting_on_customer>closed',
        'resolved>closed', 'resolved>reopened', 'closed>reopened',
        'reopened>in_progress', 'reopened>waiting_on_customer', 'reopened>resolved', 'reopened>closed'
      )
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_transition_invalid'); END;
