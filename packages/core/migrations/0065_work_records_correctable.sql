-- 工程と作業報告、業務の実行履歴を、改善のための記録として消せるようにし、作業報告を同じ案件の別の工程へ移せるようにする。
-- 版の上書きは引き続き拒否する。消したことは監査イベントに残す。
DROP TRIGGER plan_phase_no_delete;
--> statement-breakpoint
CREATE TRIGGER plan_phase_no_delete BEFORE DELETE ON plan_phase_revisions
WHEN EXISTS (
  SELECT 1 FROM plan_phase_revisions child
  WHERE json_extract(child.snapshot_json, '$.parent_id') = OLD.record_id
    AND child.record_id IS NOT OLD.record_id
) OR EXISTS (
  SELECT 1 FROM plan_phase_revisions other, json_each(other.snapshot_json, '$.depends_on') dependency
  WHERE other.record_id IS NOT OLD.record_id AND dependency.value = OLD.record_id
    AND other.revision = (SELECT max(head.revision) FROM plan_phase_revisions head WHERE head.record_id = other.record_id)
) OR EXISTS (
  SELECT 1 FROM plan_report_revisions report
  WHERE json_extract(report.snapshot_json, '$.phase_id') = OLD.record_id
    AND report.revision = (SELECT max(head.revision) FROM plan_report_revisions head WHERE head.record_id = report.record_id)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:plan_phase_referenced'); END;
--> statement-breakpoint
DROP TRIGGER plan_report_no_delete;
--> statement-breakpoint
DROP TRIGGER plan_report_fixed;
--> statement-breakpoint
CREATE TRIGGER plan_report_fixed BEFORE INSERT ON plan_report_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM plan_report_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.project_id') IS json_extract(NEW.snapshot_json, '$.project_id')
    AND json_extract(first.snapshot_json, '$.reporter_id') IS json_extract(NEW.snapshot_json, '$.reporter_id')
    AND json_extract(first.snapshot_json, '$.reported_on') IS json_extract(NEW.snapshot_json, '$.reported_on')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_report_fixed'); END;
--> statement-breakpoint
DROP TRIGGER plan_report_assignee;
--> statement-breakpoint
CREATE TRIGGER plan_report_assignee BEFORE INSERT ON plan_report_revisions
WHEN json_extract(NEW.snapshot_json, '$.phase_id') IS NOT (
  SELECT json_extract(previous.snapshot_json, '$.phase_id') FROM plan_report_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
) AND NOT EXISTS (
  SELECT 1 FROM plan_phase_revisions phase
  WHERE phase.record_id = json_extract(NEW.snapshot_json, '$.phase_id')
    AND phase.revision = (SELECT max(head.revision) FROM plan_phase_revisions head WHERE head.record_id = phase.record_id)
    AND json_extract(phase.snapshot_json, '$.status') = 'active'
    AND json_extract(phase.snapshot_json, '$.assignee_id') IS json_extract(NEW.snapshot_json, '$.reporter_id')
    AND json_extract(phase.snapshot_json, '$.project_id') IS json_extract(NEW.snapshot_json, '$.project_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_reporter_not_assigned'); END;
--> statement-breakpoint
DROP TRIGGER plan_report_unique;
--> statement-breakpoint
CREATE TRIGGER plan_report_unique BEFORE INSERT ON plan_report_revisions
WHEN json_extract(NEW.snapshot_json, '$.phase_id') IS NOT (
  SELECT json_extract(previous.snapshot_json, '$.phase_id') FROM plan_report_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
) AND EXISTS (
  SELECT 1 FROM plan_report_revisions other
  WHERE json_extract(other.snapshot_json, '$.phase_id') = json_extract(NEW.snapshot_json, '$.phase_id')
    AND json_extract(other.snapshot_json, '$.reporter_id') = json_extract(NEW.snapshot_json, '$.reporter_id')
    AND json_extract(other.snapshot_json, '$.reported_on') = json_extract(NEW.snapshot_json, '$.reported_on')
    AND other.record_id IS NOT NEW.record_id
    AND other.revision = (SELECT max(head.revision) FROM plan_report_revisions head WHERE head.record_id = other.record_id)
    AND json_extract(other.snapshot_json, '$.status') = 'recorded'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_report_duplicate'); END;
--> statement-breakpoint
DROP TRIGGER routine_run_no_delete;
