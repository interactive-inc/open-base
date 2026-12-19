-- 責任の出所の切替は、Company が採用した記録だけで確かめる。
-- 旧 trigger は open-base に無い業務の表と列を参照し、全ての切替の記録を拒んでいた。
-- 出所の表と採用の記録の一致は、出所を持つ業務が自分の migration で確かめる。
DROP TRIGGER governance_responsibility_cutover_coverage_guard;
--> statement-breakpoint
CREATE TRIGGER company_responsibility_source_cutover_coverage_guard
BEFORE INSERT ON company_responsibility_source_cutovers
BEGIN
  SELECT RAISE(ABORT, 'company_responsibility_source_cutover_coverage_invalid')
  WHERE NEW.adopted_count <> (
      SELECT count(*) FROM company_responsibility_source_adoptions
      WHERE organization_id = NEW.organization_id
        AND source_context = NEW.source_context
        AND source_kind = NEW.source_kind
        AND source_namespace = NEW.source_namespace
        AND freeze_id = NEW.freeze_id
    )
    OR EXISTS (
      SELECT 1
      FROM company_responsibility_source_adoptions adoption
      LEFT JOIN company_resource_revisions resource
        ON resource.organization_id = adoption.organization_id
        AND resource.resource_type = adoption.resource_type
        AND resource.resource_id = adoption.resource_id
        AND resource.revision = adoption.resource_revision
      WHERE adoption.organization_id = NEW.organization_id
        AND adoption.source_context = NEW.source_context
        AND adoption.source_kind = NEW.source_kind
        AND adoption.source_namespace = NEW.source_namespace
        AND adoption.freeze_id = NEW.freeze_id
        AND (adoption.source_version <> adoption.snapshot_digest OR resource.resource_id IS NULL)
    );
END;
