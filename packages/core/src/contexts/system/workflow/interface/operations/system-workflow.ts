import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import type { SystemDecisionTaskBundle } from "@open-base/core/system/workflow/domain/values/system-decision-task-bundle.value"
import type {
  SystemWorkflowDecisionPersistence,
  SystemWorkflowDecisionResult,
  SystemWorkflowWriter,
} from "@open-base/core/system/workflow/lib/system-workflow-writer"

type DecisionStateRow = Readonly<{
  case_status: "pending" | "approved" | "rejected" | "returned"
  task_outcome: "pending" | "approved" | "rejected" | "returned"
}>
type OperationOptions = Readonly<{
  decisionGuards?: ReadonlyArray<D1PreparedStatement>
  approvalGuards?: ReadonlyArray<D1PreparedStatement>
  decisionEffects?: ReadonlyArray<D1PreparedStatement>
  cancelGuards?: ReadonlyArray<D1PreparedStatement>
  cancelEffects?: ReadonlyArray<D1PreparedStatement>
  startGuards?: ReadonlyArray<D1PreparedStatement>
}>

/** System提案と判断lifecycleをD1 batchで原子的に永続化する。 */
export class SystemWorkflow {
  constructor(private readonly c: Context) {}

  withGuards(options: OperationOptions) {
    return Object.freeze({
      start: this.start.bind(this, options),
      prepareStartStatements: this.prepareStartStatements.bind(this, options),
      cancel: this.cancel.bind(this, options),
      reassign: this.reassign.bind(this),
      decide: this.decide.bind(this, options),
    })
  }

  async start(
    options: OperationOptions,
    input: Parameters<SystemWorkflowWriter["start"]>[0],
  ): Promise<number | Error> {
    const database = this.c.env.DB

    try {
      const results = await database.batch<{ number: number }>(
        this.prepareStartStatements(options, input),
      )

      const number = results.at(-1)?.results.at(0)?.number

      return number ?? new Error("system proposal number is missing")
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to start system procedure", { cause })
    }
  }

  /** 上位contextが自分の関連付けを同じD1 batchへ合成するための検証済み永続化部品。 */
  prepareStartStatements(
    options: OperationOptions,
    input: Parameters<SystemWorkflowWriter["start"]>[0],
  ): D1PreparedStatement[] {
    const database = this.c.env.DB

    return [
      ...(options.startGuards ?? []),
      ...this.prepareSupersededCaseStatements(input),
      ...this.prepareSeriesStatements(input),
      toD1Statement(
        database,
        sql`INSERT INTO system_proposals
               (id, series_id, version, procedure_key, procedure_revision, body_json,
                digest, created_by_account_id, supersedes_proposal_id, created_at)
             SELECT ${input.proposal.id}, ${input.proposal.seriesId}, ${input.proposal.version}, ${input.proposal.procedureKey}, ${input.proposal.procedureRevision}, ${input.proposal.bodyJson}, ${input.proposal.digest}, ${input.proposal.createdByAccountId}, ${input.proposal.supersedesProposalId}, ${input.proposal.createdAt.getTime()}
             WHERE EXISTS (
               SELECT 1 FROM system_accounts WHERE id = ${input.proposal.createdByAccountId} AND status = 'active'
             )`,
      ),
      abortWhenPreviousStatementChangedNoRows(database),
      toD1Statement(
        database,
        sql`INSERT INTO system_cases
               (id, subject_context, subject_kind, subject_id, subject_version,
                proposal_digest, created_by_account_id, status, created_at, updated_at)
             VALUES (${input.workflowCase.id}, ${input.workflowCase.subject.context}, ${input.workflowCase.subject.kind}, ${input.workflowCase.subject.id}, ${input.workflowCase.subject.version}, ${input.workflowCase.proposalDigest}, ${input.workflowCase.createdByAccountId}, 'pending', ${input.workflowCase.createdAt.getTime()}, ${input.workflowCase.createdAt.getTime()})`,
      ),
      toD1Statement(
        database,
        sql`INSERT INTO system_proposal_cases (proposal_id, case_id, linked_at)
             VALUES (${input.proposal.id}, ${input.workflowCase.id}, ${input.workflowCase.createdAt.getTime()})`,
      ),
      this.prepareTaskInsert(input.firstTask),
      ...this.prepareExclusionInserts(input.firstTask),
      ...this.prepareCandidateInserts(input.firstTask, true),
      toD1Statement(
        database,
        sql`SELECT number FROM system_proposal_numbers WHERE series_id = ${input.proposal.seriesId}`,
      ),
    ]
  }

  async cancel(
    options: OperationOptions,
    input: Parameters<SystemWorkflowWriter["cancel"]>[0],
  ): Promise<true | Error> {
    const database = this.c.env.DB

    try {
      const current = await toD1Statement(
        database,
        sql`SELECT workflow_case.id, workflow_case.status
         FROM system_proposal_numbers AS number
         JOIN system_proposals AS proposal ON proposal.series_id = number.series_id
         JOIN system_proposal_cases AS link ON link.proposal_id = proposal.id
         JOIN system_cases AS workflow_case ON workflow_case.id = link.case_id
         WHERE number.number = ${input.number}
           AND proposal.created_by_account_id = ${input.createdByAccountId}
         ORDER BY proposal.version DESC
         LIMIT 1`,
      ).first<{ id: string; status: string }>()

      if (current === null) {
        return new NotFoundError("application not found", "application_not_found")
      }

      if (current.status !== "pending") {
        return new ConflictError("application is already decided", "not_pending")
      }

      await database.batch([
        ...(options.cancelGuards ?? []),
        toD1Statement(
          database,
          sql`UPDATE system_decision_tasks
           SET outcome = 'cancelled', closed_at = ${input.cancelledAt.getTime()}
           WHERE case_id = ${current.id} AND outcome IS NULL`,
        ),
        toD1Statement(
          database,
          sql`UPDATE system_cases
           SET status = 'cancelled', updated_at = ${input.cancelledAt.getTime()}
           WHERE id = ${current.id} AND status = 'pending'`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        ...(options.cancelEffects ?? []),
      ])

      return true
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to cancel system procedure", { cause })
    }
  }

  async reassign(input: Parameters<SystemWorkflowWriter["reassign"]>[0]): Promise<true | Error> {
    const database = this.c.env.DB

    try {
      await database.batch([
        toD1Statement(
          database,
          sql`UPDATE system_decision_tasks
           SET outcome = 'cancelled', closed_at = ${input.reassignedAt.getTime()}
           WHERE case_id = ${input.caseId} AND task_key = ${input.taskKey} AND round = ${input.round}
             AND outcome IS NULL
             AND NOT EXISTS (
               SELECT 1 FROM system_human_attestations
               WHERE case_id = ${input.caseId} AND task_key = ${input.taskKey} AND round = ${input.round}
             )`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        this.prepareTaskInsert(input.replacement),
        ...this.prepareExclusionInserts(input.replacement),
        ...this.prepareCandidateInserts(input.replacement, true),
      ])

      return true
    } catch (cause) {
      return isAbortedByGuard(cause)
        ? new ConflictError("workflow is not repairable", "workflow_not_repairable", { cause })
        : cause instanceof Error
          ? cause
          : new Error("failed to reassign System task", { cause })
    }
  }

  private prepareSupersededCaseStatements(
    input: Parameters<SystemWorkflowWriter["start"]>[0],
  ): ReadonlyArray<D1PreparedStatement> {
    if (input.proposal.version === 1) {
      return []
    }

    return [
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_decision_tasks
         SET outcome = 'cancelled', closed_at = ${input.proposal.createdAt.getTime()}
         WHERE case_id = (
           SELECT link.case_id
           FROM system_proposal_cases AS link
           WHERE link.proposal_id = ${input.proposal.supersedesProposalId}
         ) AND outcome IS NULL`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_cases
         SET status = 'cancelled', updated_at = ${input.proposal.createdAt.getTime()}
         WHERE id = (
           SELECT link.case_id
           FROM system_proposal_cases AS link
           WHERE link.proposal_id = ${input.proposal.supersedesProposalId}
         ) AND status = 'pending'`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE
           WHEN NOT EXISTS (
             SELECT 1
             FROM system_proposals AS previous
             JOIN system_proposal_numbers AS number
               ON number.series_id = previous.series_id
             JOIN system_proposal_cases AS link ON link.proposal_id = previous.id
             JOIN system_cases AS workflow_case ON workflow_case.id = link.case_id
             WHERE previous.id = ${input.proposal.supersedesProposalId}
               AND previous.series_id = ${input.proposal.seriesId}
               AND previous.version = ${input.proposal.version} - 1
               AND previous.created_by_account_id = ${input.proposal.createdByAccountId}
               AND workflow_case.status IN ('returned', 'rejected', 'cancelled')
           ) THEN json_extract('', '$')
           ELSE 1
         END AS valid_supersession`,
      ),
    ]
  }

  private prepareSeriesStatements(
    input: Parameters<SystemWorkflowWriter["start"]>[0],
  ): ReadonlyArray<D1PreparedStatement> {
    if (input.proposal.version > 1) {
      return []
    }

    return [
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_proposal_series
           (id, procedure_key, created_by_account_id, created_at)
         SELECT ${input.proposal.seriesId}, ${input.proposal.procedureKey}, ${input.proposal.createdByAccountId}, ${input.proposal.createdAt.getTime()}
         WHERE EXISTS (
           SELECT 1 FROM system_accounts WHERE id = ${input.proposal.createdByAccountId} AND status = 'active'
         )`,
      ),
      abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_proposal_numbers (series_id) VALUES (${input.proposal.seriesId})`,
      ),
    ]
  }

  async decide(
    options: OperationOptions,
    input: SystemWorkflowDecisionPersistence,
  ): Promise<SystemWorkflowDecisionResult | Error> {
    const database = this.c.env.DB

    try {
      const statements: D1PreparedStatement[] = [
        ...(options.decisionGuards ?? []),
        toD1Statement(
          database,
          sql`INSERT INTO system_human_attestations
               (id, case_id, task_key, round, actor_account_id, represented_account_id,
                delegation_id, action, proposal_digest, comment, decided_at)
             SELECT ${input.attestation.id}, ${input.attestation.caseId}, ${input.attestation.taskKey}, ${input.attestation.round}, ${input.attestation.actorAccountId}, ${input.attestation.representedAccountId}, ${input.attestation.delegationId}, ${input.attestation.action}, ${input.attestation.proposalDigest}, ${input.attestation.comment}, ${input.attestation.decidedAt.getTime()}
             WHERE EXISTS (
               SELECT 1 FROM system_accounts
               WHERE id = ${input.attestation.actorAccountId} AND status = 'active' AND closed_at IS NULL AND created_at <= ${input.attestation.decidedAt.getTime()}
             )
             AND EXISTS (
               SELECT 1 FROM system_accounts
               WHERE id = ${input.attestation.representedAccountId} AND status = 'active' AND closed_at IS NULL AND created_at <= ${input.attestation.decidedAt.getTime()}
             )
             AND EXISTS (SELECT 1 FROM system_principals WHERE account_id = ${input.attestation.actorAccountId} AND kind = 'human' AND created_at <= ${input.attestation.decidedAt.getTime()})
             AND EXISTS (SELECT 1 FROM system_principals WHERE account_id = ${input.attestation.representedAccountId} AND kind = 'human' AND created_at <= ${input.attestation.decidedAt.getTime()})`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        toD1Statement(
          database,
          sql`WITH votes AS (
               SELECT count(*) AS participant_count,
                      count(*) FILTER (WHERE action = 'approve') AS approval_count,
                      count(*) FILTER (WHERE action = 'reject') AS rejection_count,
                      count(*) FILTER (WHERE action = 'return') AS return_count
               FROM system_human_attestations
               WHERE case_id = ${input.attestation.caseId} AND task_key = ${input.attestation.taskKey} AND round = ${input.attestation.round}
             ), decision AS (
               SELECT CASE
                 WHEN votes.return_count > 0 THEN 'returned'
                 WHEN votes.rejection_count > 0 AND (
                   task.negative_decision_rule = 'any-reject'
                   OR votes.rejection_count > (
                     SELECT count(*) FROM system_decision_task_candidates
                     WHERE case_id = ${input.attestation.caseId} AND task_key = ${input.attestation.taskKey} AND round = ${input.attestation.round}
                   ) - task.required_approvals
                 ) THEN 'rejected'
                 WHEN votes.approval_count >= task.required_approvals
                   AND votes.participant_count >= task.required_participants THEN 'approved'
                 ELSE NULL
               END AS outcome
               FROM system_decision_tasks AS task CROSS JOIN votes
               WHERE task.case_id = ${input.attestation.caseId} AND task.task_key = ${input.attestation.taskKey} AND task.round = ${input.attestation.round}
                 AND task.proposal_digest = ${input.attestation.proposalDigest}
             )
             UPDATE system_decision_tasks
             SET outcome = (SELECT outcome FROM decision), closed_at = ${input.decidedAt.getTime()}
             WHERE case_id = ${input.attestation.caseId} AND task_key = ${input.attestation.taskKey} AND round = ${input.attestation.round}
               AND proposal_digest = ${input.attestation.proposalDigest}
               AND outcome IS NULL
               AND (SELECT outcome FROM decision) IS NOT NULL`,
        ),
        ...(options.approvalGuards ?? []),
        ...this.prepareNextTaskStatements(input),
        toD1Statement(
          database,
          sql`UPDATE system_cases
             SET status = CASE
                   WHEN EXISTS (
                     SELECT 1 FROM system_decision_tasks
                     WHERE case_id = ${input.attestation.caseId} AND outcome = 'rejected'
                   ) THEN 'rejected'
                   WHEN EXISTS (
                     SELECT 1 FROM system_decision_tasks
                     WHERE case_id = ${input.attestation.caseId} AND outcome = 'returned'
                   ) THEN 'returned'
                   ELSE 'approved'
                 END,
                 updated_at = ${input.decidedAt.getTime()}
             WHERE id = ${input.attestation.caseId} AND status = 'pending'
               AND NOT EXISTS (
                 SELECT 1 FROM system_decision_tasks
                 WHERE case_id = ${input.attestation.caseId} AND outcome IS NULL
               )`,
        ),
        ...(options.decisionEffects ?? []),
        toD1Statement(
          database,
          sql`SELECT
               workflow_case.status AS case_status,
               coalesce(task.outcome, 'pending') AS task_outcome
             FROM system_cases AS workflow_case
             JOIN system_decision_tasks AS task
               ON task.case_id = workflow_case.id
              AND task.task_key = ${input.attestation.taskKey}
              AND task.round = ${input.attestation.round}
             WHERE workflow_case.id = ${input.attestation.caseId}`,
        ),
      ]

      const results = await database.batch<DecisionStateRow>(statements)
      const row = results.at(-1)?.results.at(0)

      return row === undefined
        ? new Error("system decision state is missing")
        : { caseStatus: row.case_status, taskOutcome: row.task_outcome }
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("failed to decide system task", { cause })
    }
  }

  private prepareTaskInsert(input: SystemDecisionTaskBundle): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO system_decision_tasks
           (case_id, task_key, round, required_approvals, required_participants,
            negative_decision_rule, delegation_policy, return_policy,
            proposal_digest, opened_at, due_at)
         VALUES (${input.task.caseId}, ${input.task.key}, ${input.task.round}, ${input.task.requiredApprovals}, ${input.task.requiredParticipants}, ${input.task.negativeDecisionRule}, ${input.task.delegationPolicy}, ${input.task.returnPolicy}, ${input.task.proposalDigest}, ${input.task.openedAt.getTime()}, ${input.task.dueAt?.getTime() ?? null})`,
    )
  }

  private prepareExclusionInserts(
    input: SystemDecisionTaskBundle,
  ): ReadonlyArray<D1PreparedStatement> {
    return input.exclusions.map((exclusion) =>
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_decision_task_exclusions
             (case_id, task_key, round, excluded_account_id, reason)
           VALUES (${input.task.caseId}, ${input.task.key}, ${input.task.round}, ${exclusion.accountId}, ${exclusion.reason})`,
      ),
    )
  }

  private prepareCandidateInserts(
    input: SystemDecisionTaskBundle,
    abortWhenInactive: boolean,
  ): ReadonlyArray<D1PreparedStatement> {
    return input.candidates.flatMap((candidate) => {
      const insert = toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_decision_task_candidates
             (case_id, task_key, round, candidate_account_id, source,
              evidence_context, evidence_kind, evidence_id, evidence_version,
              eligibility_digest, eligible_from, resolved_at)
           SELECT ${input.task.caseId}, ${input.task.key}, ${input.task.round}, ${candidate.accountId}, ${candidate.source}, ${candidate.evidenceContext}, ${candidate.evidenceKind}, ${candidate.evidenceId}, ${candidate.evidenceVersion}, ${candidate.eligibilityDigest}, ${candidate.eligibleFrom?.getTime() ?? null}, ${candidate.resolvedAt.getTime()}
           WHERE EXISTS (
             SELECT 1 FROM system_accounts WHERE id = ${candidate.accountId} AND status = 'active' AND closed_at IS NULL AND created_at <= ${candidate.resolvedAt.getTime()}
           )
           AND EXISTS (SELECT 1 FROM system_principals WHERE account_id = ${candidate.accountId} AND kind = 'human' AND created_at <= ${candidate.resolvedAt.getTime()})`,
      )

      return abortWhenInactive
        ? [insert, abortWhenPreviousStatementChangedNoRows(this.c.env.DB)]
        : [insert]
    })
  }

  private prepareNextTaskStatements(
    input: SystemWorkflowDecisionPersistence,
  ): ReadonlyArray<D1PreparedStatement> {
    if (input.nextTask === null) {
      return []
    }

    const previous = input.attestation
    const task = input.nextTask

    const conditionalTaskInsert = toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO system_decision_tasks
           (case_id, task_key, round, required_approvals, required_participants,
            negative_decision_rule, delegation_policy, return_policy,
            proposal_digest, opened_at, due_at)
         SELECT ${task.task.caseId}, ${task.task.key}, ${task.task.round}, ${task.task.requiredApprovals}, ${task.task.requiredParticipants}, ${task.task.negativeDecisionRule}, ${task.task.delegationPolicy}, ${task.task.returnPolicy}, ${task.task.proposalDigest}, ${task.task.openedAt.getTime()}, ${task.task.dueAt?.getTime() ?? null}
         WHERE EXISTS (
           SELECT 1 FROM system_decision_tasks
           WHERE case_id = ${task.task.caseId} AND task_key = ${previous.taskKey} AND round = ${previous.round} AND outcome = 'approved'
         )`,
    )

    const exclusions = task.exclusions.map((exclusion) =>
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_decision_task_exclusions
             (case_id, task_key, round, excluded_account_id, reason)
           SELECT ${task.task.caseId}, ${task.task.key}, ${task.task.round}, ${exclusion.accountId}, ${exclusion.reason}
           WHERE EXISTS (
             SELECT 1 FROM system_decision_tasks
             WHERE case_id = ${task.task.caseId} AND task_key = ${task.task.key} AND round = ${task.task.round} AND outcome IS NULL
           )`,
      ),
    )

    const candidates = task.candidates.map((candidate) =>
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_decision_task_candidates
             (case_id, task_key, round, candidate_account_id, source,
              evidence_context, evidence_kind, evidence_id, evidence_version,
              eligibility_digest, eligible_from, resolved_at)
           SELECT ${task.task.caseId}, ${task.task.key}, ${task.task.round}, ${candidate.accountId}, ${candidate.source}, ${candidate.evidenceContext}, ${candidate.evidenceKind}, ${candidate.evidenceId}, ${candidate.evidenceVersion}, ${candidate.eligibilityDigest}, ${candidate.eligibleFrom?.getTime() ?? null}, ${candidate.resolvedAt.getTime()}
           WHERE EXISTS (
             SELECT 1 FROM system_decision_tasks
             WHERE case_id = ${task.task.caseId} AND task_key = ${task.task.key} AND round = ${task.task.round} AND outcome IS NULL
           )
           AND EXISTS (
             SELECT 1 FROM system_accounts WHERE id = ${candidate.accountId} AND status = 'active' AND closed_at IS NULL AND created_at <= ${candidate.resolvedAt.getTime()}
           )
           AND EXISTS (SELECT 1 FROM system_principals WHERE account_id = ${candidate.accountId} AND kind = 'human' AND created_at <= ${candidate.resolvedAt.getTime()})`,
      ),
    )

    const invariant = toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE
           WHEN EXISTS (
             SELECT 1 FROM system_decision_tasks
             WHERE case_id = ${task.task.caseId} AND task_key = ${task.task.key} AND round = ${task.task.round} AND outcome IS NULL
           ) AND (
             SELECT count(*) FROM system_decision_task_candidates
             WHERE case_id = ${task.task.caseId} AND task_key = ${task.task.key} AND round = ${task.task.round}
           ) <> ${task.candidates.length}
           THEN json_extract('', '$')
           ELSE 1
         END AS ok`,
    )

    return [conditionalTaskInsert, ...exclusions, ...candidates, invariant]
  }
}
