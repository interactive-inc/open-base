-- 判断者を付け替えると、元の回の段は取り消しで残り、同じ段の次の回が続きを受け持つ。案件の承認は全ての回に承認を
-- 求めていたため、付け替えた申請は最後の人が承認しても確定できなかった。付け替えと同じく、判断が一つも無いまま
-- 取り消され、次の回がある回だけを数えない。
DROP TRIGGER system_cases_approved_tasks;
--> statement-breakpoint
CREATE TRIGGER system_cases_approved_tasks
BEFORE UPDATE OF status ON system_cases
WHEN NEW.status = 'approved' AND (
  NOT EXISTS (
    SELECT 1 FROM system_decision_tasks
    WHERE case_id = NEW.id
  )
  OR EXISTS (
    SELECT 1 FROM system_decision_tasks AS task
    WHERE task.case_id = NEW.id
      AND task.outcome IS NOT 'approved'
      AND NOT (
        task.outcome IS 'cancelled'
        AND EXISTS (
          SELECT 1 FROM system_decision_tasks AS successor
          WHERE
            successor.case_id = task.case_id
            AND successor.task_key = task.task_key
            AND successor.round > task.round
        )
        AND NOT EXISTS (
          SELECT 1 FROM system_human_attestations AS attestation
          WHERE
            attestation.case_id = task.case_id
            AND attestation.task_key = task.task_key
            AND attestation.round = task.round
        )
      )
  )
)
BEGIN
  SELECT RAISE(ABORT, 'system case approval requires approved tasks');
END;
--> statement-breakpoint
-- 候補が必要な承認の数より少ない段は、却下が一つも無くても却下で閉じられた。domain の DecisionTaskEntity と同じく、
-- 却下で閉じる段には却下を一つ以上求め、差し戻しのある段は却下で閉じない。
DROP TRIGGER system_decision_tasks_negative_evidence;
--> statement-breakpoint
CREATE TRIGGER system_decision_tasks_negative_evidence
BEFORE UPDATE OF outcome ON system_decision_tasks
WHEN (
  NEW.outcome = 'returned'
  AND NOT EXISTS (
    SELECT 1 FROM system_human_attestations
    WHERE
      case_id = NEW.case_id
      AND task_key = NEW.task_key
      AND round = NEW.round
      AND action = 'return'
  )
)
OR (
  NEW.outcome = 'rejected'
  AND (
    NOT EXISTS (
      SELECT 1 FROM system_human_attestations
      WHERE
        case_id = NEW.case_id
        AND task_key = NEW.task_key
        AND round = NEW.round
        AND action = 'reject'
    )
    OR EXISTS (
      SELECT 1 FROM system_human_attestations
      WHERE
        case_id = NEW.case_id
        AND task_key = NEW.task_key
        AND round = NEW.round
        AND action = 'return'
    )
    OR (
      NEW.negative_decision_rule = 'approval-impossible'
      AND (
        SELECT count(*) FROM system_human_attestations
        WHERE
          case_id = NEW.case_id
          AND task_key = NEW.task_key
          AND round = NEW.round
          AND action = 'reject'
      ) <= (
        SELECT count(*) FROM system_decision_task_candidates
        WHERE
          case_id = NEW.case_id
          AND task_key = NEW.task_key
          AND round = NEW.round
      ) - NEW.required_approvals
    )
  )
)
BEGIN
  SELECT RAISE(ABORT, 'decision task outcome requires matching attestation');
END;
