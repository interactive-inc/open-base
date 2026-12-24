-- 承認の決まりのうち、表が必要より狭く縛っていた四つを緩める。行は変わらない。
-- 一つ目は手続きの名前で、操作の名前（device.register など）をそのまま使えるように、点とコロンを許す。二つ目は判断の候補の
-- 資格の要約（eligibility_digest）で、要約を残していない前の記録も移せるように、空を許す。三つ目は案件の対象で、基盤が持つ
-- もの（context が system）のうち、提案のほかも対象にできるようにする。四つ目は代理で、手続きの範囲と案件の範囲を同時に付け
-- られるようにする。判断を保存するときの二つのtriggerは、付けた範囲をどちらも確かめる。
-- CHECK は後から変えられないので、手続きと候補の表を作り直して行を戻し、付いていた索引とtriggerを作り直す。手続きの表は
-- ほかの表が指しているので、外部キーの確認を、行を戻し終える所まで遅らせる。
PRAGMA defer_foreign_keys = true;
--> statement-breakpoint
CREATE TABLE _stage_system_procedure_definitions AS SELECT * FROM system_procedure_definitions ORDER BY rowid;
--> statement-breakpoint
DROP TABLE system_procedure_definitions;
--> statement-breakpoint
CREATE TABLE system_procedure_definitions (
  -- 旧来の主キーで行を足す書込みが残るため、主キーは列の既定値でも採番する。
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  key TEXT NOT NULL UNIQUE
    CHECK (
      length(key) BETWEEN 1 AND 100
      AND key NOT GLOB '*[^a-z0-9_.:-]*'
      AND substr(key, 1, 1) GLOB '[a-z]'
    ),
  current_revision INTEGER NOT NULL CHECK (current_revision > 0),
  status TEXT NOT NULL CHECK (status IN ('active', 'retired')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL CHECK (updated_at >= created_at),
  CHECK (length(id) = 36 AND id NOT GLOB '*[^0-9a-f-]*' AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND length(replace(id, '-', '')) = 32 AND substr(id, 15, 1) GLOB '[1-8]' AND substr(id, 20, 1) GLOB '[89ab]')
);
--> statement-breakpoint
CREATE INDEX system_procedure_definitions_status_idx
  ON system_procedure_definitions (status, updated_at);
--> statement-breakpoint
INSERT INTO system_procedure_definitions (
  id, key, current_revision, status, created_at, updated_at
)
SELECT
  id, key, current_revision, status, created_at, updated_at
FROM _stage_system_procedure_definitions ORDER BY rowid;
--> statement-breakpoint
DROP TABLE _stage_system_procedure_definitions;
--> statement-breakpoint
CREATE TRIGGER system_procedure_definitions_identity_update
BEFORE UPDATE OF id ON system_procedure_definitions
WHEN NEW.id IS NOT OLD.id
BEGIN SELECT RAISE(ABORT, 'record_identity_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER system_procedure_definitions_monotonic_lifecycle
BEFORE UPDATE ON system_procedure_definitions
WHEN
  NEW.key IS NOT OLD.key
  OR NEW.created_at IS NOT OLD.created_at
  OR NEW.updated_at < OLD.updated_at
  OR NEW.current_revision NOT IN (OLD.current_revision, OLD.current_revision + 1)
  OR (OLD.status = 'retired' AND NEW.status IS NOT OLD.status)
  OR (
    NEW.current_revision IS OLD.current_revision
    AND NEW.status IS OLD.status
    AND NEW.updated_at IS NOT OLD.updated_at
  )
  OR (
    NEW.current_revision = OLD.current_revision + 1
    AND NOT EXISTS (
      SELECT 1 FROM system_procedure_definition_revisions
      WHERE procedure_key = OLD.key AND revision = NEW.current_revision
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'system procedure lifecycle is not monotonic');
END;
--> statement-breakpoint
CREATE TRIGGER system_procedure_definitions_prevent_delete
BEFORE DELETE ON system_procedure_definitions
BEGIN
  SELECT RAISE(ABORT, 'system procedure is immutable');
END;
--> statement-breakpoint
CREATE TABLE _stage_system_decision_task_candidates AS SELECT * FROM system_decision_task_candidates ORDER BY rowid;
--> statement-breakpoint
DROP TABLE system_decision_task_candidates;
--> statement-breakpoint
CREATE TABLE system_decision_task_candidates (
  -- 旧来の主キーで行を足す書込みが残るため、主キーは列の既定値でも採番する。
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  case_id TEXT NOT NULL,
  task_key TEXT NOT NULL,
  round INTEGER NOT NULL,
  candidate_account_id TEXT NOT NULL
    REFERENCES system_accounts(id) ON DELETE RESTRICT,
  source TEXT NOT NULL
    CHECK (source IN ('primary', 'escalation')),
  evidence_context TEXT NOT NULL
    CHECK (length(evidence_context) BETWEEN 1 AND 100),
  evidence_kind TEXT NOT NULL
    CHECK (length(evidence_kind) BETWEEN 1 AND 100),
  evidence_id TEXT NOT NULL
    CHECK (length(evidence_id) BETWEEN 1 AND 512),
  evidence_version TEXT NOT NULL
    CHECK (length(evidence_version) BETWEEN 1 AND 255),
  eligibility_digest TEXT
    CHECK (
      eligibility_digest IS NULL
      OR (length(eligibility_digest) = 64 AND eligibility_digest NOT GLOB '*[^0-9a-f]*')
    ),
  eligible_from INTEGER,
  resolved_at INTEGER NOT NULL,
  CHECK (eligible_from IS NULL OR eligible_from >= resolved_at),
  CHECK (
    (source = 'primary' AND eligible_from IS NULL)
    OR (source = 'escalation' AND eligible_from IS NOT NULL)
  ),
  UNIQUE (case_id, task_key, round, candidate_account_id, source),
  FOREIGN KEY (case_id, task_key, round)
    REFERENCES system_decision_tasks(case_id, task_key, round) ON DELETE RESTRICT,
  CHECK (length(id) = 36 AND id NOT GLOB '*[^0-9a-f-]*' AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND length(replace(id, '-', '')) = 32 AND substr(id, 15, 1) GLOB '[1-8]' AND substr(id, 20, 1) GLOB '[89ab]')
);
--> statement-breakpoint
CREATE INDEX system_decision_task_candidates_account_idx
  ON system_decision_task_candidates (candidate_account_id, resolved_at);
--> statement-breakpoint
CREATE UNIQUE INDEX system_decision_task_candidates_account_uniq
  ON system_decision_task_candidates (case_id, task_key, round, candidate_account_id);
--> statement-breakpoint
INSERT INTO system_decision_task_candidates (
  id, case_id, task_key, round, candidate_account_id, source, evidence_context, evidence_kind,
  evidence_id, evidence_version, eligibility_digest, eligible_from, resolved_at
)
SELECT
  id, case_id, task_key, round, candidate_account_id, source, evidence_context, evidence_kind,
  evidence_id, evidence_version, eligibility_digest, eligible_from, resolved_at
FROM _stage_system_decision_task_candidates ORDER BY rowid;
--> statement-breakpoint
DROP TABLE _stage_system_decision_task_candidates;
--> statement-breakpoint
CREATE TRIGGER system_decision_task_candidates_identity_update
BEFORE UPDATE OF id ON system_decision_task_candidates
WHEN NEW.id IS NOT OLD.id
BEGIN SELECT RAISE(ABORT, 'record_identity_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER system_decision_task_candidates_prevent_delete
BEFORE DELETE ON system_decision_task_candidates
BEGIN
  SELECT RAISE(ABORT, 'decision task candidate is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER system_decision_task_candidates_prevent_update
BEFORE UPDATE ON system_decision_task_candidates
BEGIN
  SELECT RAISE(ABORT, 'decision task candidate is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER system_decision_task_candidates_valid_insert
BEFORE INSERT ON system_decision_task_candidates
WHEN
  NOT EXISTS (
    SELECT 1 FROM system_decision_tasks
    WHERE
      case_id = NEW.case_id
      AND task_key = NEW.task_key
      AND round = NEW.round
      AND closed_at IS NULL
  )
  OR EXISTS (
    SELECT 1 FROM system_human_attestations
    WHERE
      case_id = NEW.case_id
      AND task_key = NEW.task_key
      AND round = NEW.round
  )
  OR EXISTS (
    SELECT 1 FROM system_cases
    WHERE id = NEW.case_id AND created_by_account_id = NEW.candidate_account_id
  )
  OR EXISTS (
    SELECT 1 FROM system_decision_task_exclusions
    WHERE
      case_id = NEW.case_id
      AND task_key = NEW.task_key
      AND round = NEW.round
      AND excluded_account_id = NEW.candidate_account_id
  )
BEGIN
  SELECT RAISE(ABORT, 'invalid decision task candidate');
END;
--> statement-breakpoint
CREATE TRIGGER system_decision_candidate_requires_human
BEFORE INSERT ON system_decision_task_candidates
WHEN NOT EXISTS (
  SELECT 1 FROM system_active_accounts
  WHERE account_id = NEW.candidate_account_id AND kind = 'human' AND created_at <= NEW.resolved_at
)
BEGIN
  SELECT RAISE(ABORT, 'system_decision_candidate_requires_human');
END;
--> statement-breakpoint
DROP TRIGGER system_proposal_cases_valid_insert;
--> statement-breakpoint
CREATE TRIGGER system_proposal_cases_valid_insert
BEFORE INSERT ON system_proposal_cases
WHEN NOT EXISTS (
  SELECT 1
  FROM system_proposals AS proposal
  JOIN system_cases AS workflow_case ON workflow_case.id = NEW.case_id
  WHERE proposal.id = NEW.proposal_id
    AND (
      workflow_case.subject_context <> 'system'
      OR workflow_case.subject_kind <> 'proposal'
      OR (
        workflow_case.subject_id = proposal.series_id
        AND workflow_case.subject_version = CAST(proposal.version AS TEXT)
      )
    )
    AND workflow_case.proposal_digest = proposal.digest
    AND workflow_case.created_by_account_id = proposal.created_by_account_id
    AND workflow_case.created_at = NEW.linked_at
)
BEGIN
  SELECT RAISE(ABORT, 'system proposal case does not match');
END;
--> statement-breakpoint
DROP TRIGGER system_delegation_procedure_scopes_valid_insert;
