-- 会社の申請の案件は、申請の系列と提案の版を一つの形で指す。人事変更の申請だけが自分の記録を指し、ほかの申請が
-- 提案そのものを指していたので、形で見分けられず、操作の名前の一覧で絞っていた。
-- 評価のように自分の記録を指す案件と、会社の規程でない提案は変えない。要約、状態、時刻も変えない。
DROP TRIGGER system_cases_monotonic_lifecycle;
--> statement-breakpoint

UPDATE system_cases
SET
  subject_context = 'company',
  subject_kind = 'application',
  subject_id = proposal.series_id,
  subject_version = CAST(proposal.version AS TEXT)
FROM system_proposal_cases AS link
JOIN system_proposals AS proposal ON proposal.id = link.proposal_id
JOIN system_procedure_definition_revisions AS revision
  ON revision.procedure_key = proposal.procedure_key
 AND revision.revision = proposal.procedure_revision
WHERE link.case_id = system_cases.id
  AND (
    (
      system_cases.subject_context = 'company'
      AND system_cases.subject_kind = 'personnel-action-request'
    )
    OR (
      system_cases.subject_context = 'system'
      AND system_cases.subject_kind = 'proposal'
      AND json_extract(revision.decision_policy_json, '$.qualificationContext') = 'company'
    )
  );
--> statement-breakpoint

CREATE TRIGGER system_cases_monotonic_lifecycle
BEFORE UPDATE ON system_cases
WHEN
  NEW.id IS NOT OLD.id
  OR NEW.subject_context IS NOT OLD.subject_context
  OR NEW.subject_kind IS NOT OLD.subject_kind
  OR NEW.subject_id IS NOT OLD.subject_id
  OR NEW.subject_version IS NOT OLD.subject_version
  OR NEW.proposal_digest IS NOT OLD.proposal_digest
  OR NEW.created_by_account_id IS NOT OLD.created_by_account_id
  OR NEW.created_at IS NOT OLD.created_at
  OR NEW.updated_at < OLD.updated_at
  OR (NEW.status IS OLD.status AND NEW.updated_at IS NOT OLD.updated_at)
  OR (
    NEW.status IS NOT OLD.status
    AND NOT (
      (OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected', 'returned', 'cancelled'))
      OR (OLD.status = 'approved' AND NEW.status = 'executed')
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'system case lifecycle is not monotonic');
END;
