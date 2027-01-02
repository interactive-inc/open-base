import {
  systemProcedureDefinitions as definitions,
  systemProposalCases as links,
  systemProposalNumbers as numbers,
  systemProposals as proposals,
  systemProposalSeries as series,
} from "@open-base/core/database/schema/approval/workflow/system-procedure"
import {
  systemCases as cases,
  systemDecisionTaskCandidates as candidates,
  systemDecisionTaskExclusions as exclusions,
  systemDecisionTasks as tasks,
  systemExecutionAuthorizations as grants,
  systemHumanAttestations as attestations,
} from "@open-base/core/database/schema/approval/workflow/system-workflow"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import type { BatchStatement } from "@open-base/core/lib/database/batch-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnavailableError } from "@open-base/core/lib/errors"
import { ActiveAccountIdsSql } from "@open-base/core/access/identity/interface/queries/active-account-ids-sql"
import { DecisionTaskEntity } from "@open-base/core/approval/workflow/domain/entities/decision-task.entity"
import { ExecutionGrantEntity } from "@open-base/core/approval/workflow/domain/entities/execution-grant.entity"
import { HumanAttestationEntity } from "@open-base/core/approval/workflow/domain/entities/human-attestation.entity"
import { ProposalEntity } from "@open-base/core/approval/workflow/domain/entities/proposal.entity"
import { WorkflowCaseEntity } from "@open-base/core/approval/workflow/domain/entities/workflow-case.entity"
import { EffectiveDelegationSql } from "@open-base/core/approval/workflow/interface/queries/effective-delegation-sql"
import { and, asc, eq, inArray, sql } from "drizzle-orm"

/** 案件を、提案の版、判断段階、判断、実行の許可と一緒に読み書きする。 */
export class WorkflowCaseRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(
    caseId: WorkflowCaseEntity["id"],
  ): Promise<WorkflowCaseEntity | null | UnavailableError> {
    const database = this.c.var.database

    try {
      const rows = await database.batch([
        database.select().from(cases).where(eq(cases.id, caseId)),
        database
          .select()
          .from(proposals)
          .where(
            inArray(
              proposals.id,
              database.select({ id: links.proposalId }).from(links).where(eq(links.caseId, caseId)),
            ),
          ),
        database
          .select()
          .from(tasks)
          .where(eq(tasks.caseId, caseId))
          .orderBy(asc(tasks.openedAt), sql`rowid`),
        database.select().from(candidates).where(eq(candidates.caseId, caseId)),
        database.select().from(exclusions).where(eq(exclusions.caseId, caseId)),
        database
          .select()
          .from(attestations)
          .where(eq(attestations.caseId, caseId))
          .orderBy(asc(attestations.decidedAt), sql`rowid`),
        database.select().from(grants).where(eq(grants.caseId, caseId)),
      ])

      const row = rows[0][0]
      const proposal = rows[1][0]

      if (row === undefined || proposal === undefined) {
        return null
      }

      return new WorkflowCaseEntity({
        id: caseId,
        proposal: new ProposalEntity(proposal),
        subject: {
          context: row.subjectContext,
          kind: row.subjectKind,
          id: row.subjectId,
          version: row.subjectVersion,
        },
        status: row.status,
        updatedAt: row.updatedAt,
        tasks: rows[2].map((task) => {
          const belongs = (other: Readonly<{ taskKey: string; round: number }>) =>
            other.taskKey === task.taskKey && other.round === task.round

          return new DecisionTaskEntity({
            ...task,
            key: task.taskKey,
            candidates: rows[3]
              .filter(belongs)
              .map((candidate) => ({ ...candidate, accountId: candidate.candidateAccountId })),
            exclusions: rows[4].filter(belongs).map((exclusion) => ({
              accountId: exclusion.excludedAccountId,
              reason: exclusion.reason,
            })),
            attestations: rows[5]
              .filter(belongs)
              .map((attestation) => new HumanAttestationEntity(attestation)),
          })
        }),
        grants: rows[6].map((grant) => new ExecutionGrantEntity(grant)),
        stored: {
          status: row.status,
          entries:
            rows[2].length +
            rows[5].length +
            rows[6].length +
            rows[6].filter((grant) => grant.usedAt !== null).length,
        },
        changes: [],
      })
    } catch (cause) {
      return new UnavailableError("workflow_unavailable", undefined, { cause })
    }
  }

  /**
   * 積んだ変化を、起きた順に保存する文。業務の書き込みと同じバッチに並べると、両方が確定するか、両方が取り消される。
   *
   * 読んだ後に案件が変わっていれば `workflow_case_changed`、手続きの版が替わっていれば `workflow_procedure_changed`、
   * 判断する人か許可を受ける人、使う人が今は有効でなければ `workflow_account_unavailable`、代理の委任が切れていれば
   * `workflow_delegation_ended` の理由でバッチを止める。
   */
  prepareSave(workflowCase: WorkflowCaseEntity): ReadonlyArray<BatchStatement> {
    const statements = workflowCase.changes.flatMap((change) => {
      switch (change.kind) {
        case "proposed":
          return this.prepareProposal(workflowCase)
        case "task_opened":
          return this.prepareTask(workflowCase, change.task)
        case "attested":
          return this.prepareAttestation(workflowCase, change.task, change.attestation)
        case "task_closed":
          return [
            this.c.var.database
              .update(tasks)
              .set({ outcome: change.task.outcome, closedAt: change.task.closedAt })
              .where(
                and(
                  eq(tasks.caseId, workflowCase.id),
                  eq(tasks.taskKey, change.task.key),
                  eq(tasks.round, change.task.round),
                ),
              ),
          ]
        case "status_changed":
          return [
            this.c.var.database
              .update(cases)
              .set({ status: change.status, updatedAt: change.at })
              .where(eq(cases.id, workflowCase.id)),
          ]
        case "execution_granted":
          return [
            this.requireAccounts([change.grant.grantedToAccountId]),
            this.c.var.database.insert(grants).values({
              ...change.grant,
              caseId: workflowCase.id,
              proposalDigest: workflowCase.proposal.digest,
            }),
          ]
        case "execution_used":
          return [
            this.requireAccounts([change.grant.grantedToAccountId]),
            this.c.var.database
              .update(grants)
              .set({ usedAt: change.grant.usedAt })
              .where(eq(grants.id, change.grant.id)),
          ]
      }
    })

    return workflowCase.stored === null
      ? statements
      : [this.requireUnchanged(workflowCase.id, workflowCase.stored), ...statements]
  }

  private prepareProposal(workflowCase: WorkflowCaseEntity): ReadonlyArray<BatchStatement> {
    const database = this.c.var.database

    const origin =
      workflowCase.proposal.version > 1
        ? []
        : [
            database.insert(series).values({
              id: workflowCase.proposal.seriesId,
              procedureKey: workflowCase.proposal.procedureKey,
              createdByAccountId: workflowCase.proposal.createdByAccountId,
              createdAt: workflowCase.proposal.createdAt,
            }),
            database.insert(numbers).values({ seriesId: workflowCase.proposal.seriesId }),
          ]

    return [
      abortUnless({
        database,
        condition: sql`EXISTS (SELECT 1 FROM ${definitions}
          WHERE ${definitions.key} = ${workflowCase.proposal.procedureKey}
            AND ${definitions.status} = 'active'
            AND ${definitions.currentRevision} = ${workflowCase.proposal.procedureRevision})`,
        reason: "workflow_procedure_changed",
      }),
      this.requireAccounts([workflowCase.proposal.createdByAccountId]),
      ...origin,
      database.insert(proposals).values(workflowCase.proposal),
      database.insert(cases).values({
        id: workflowCase.id,
        subjectContext: workflowCase.subject.context,
        subjectKind: workflowCase.subject.kind,
        subjectId: workflowCase.subject.id,
        subjectVersion: workflowCase.subject.version,
        proposalDigest: workflowCase.proposal.digest,
        createdByAccountId: workflowCase.proposal.createdByAccountId,
        status: "pending",
        createdAt: workflowCase.proposal.createdAt,
        updatedAt: workflowCase.proposal.createdAt,
      }),
      database.insert(links).values({
        proposalId: workflowCase.proposal.id,
        caseId: workflowCase.id,
        linkedAt: workflowCase.proposal.createdAt,
      }),
    ]
  }

  private prepareTask(
    workflowCase: WorkflowCaseEntity,
    task: DecisionTaskEntity,
  ): ReadonlyArray<BatchStatement> {
    const database = this.c.var.database
    const reference = { caseId: workflowCase.id, taskKey: task.key, round: task.round }

    return [
      this.requireAccounts(
        task.candidates.map((candidate) => candidate.accountId),
        task.openedAt,
      ),
      database.insert(tasks).values({
        ...reference,
        requiredApprovals: task.requiredApprovals,
        requiredParticipants: task.requiredParticipants,
        negativeDecisionRule: task.negativeDecisionRule,
        delegationPolicy: task.delegationPolicy,
        returnPolicy: task.returnPolicy,
        proposalDigest: workflowCase.proposal.digest,
        openedAt: task.openedAt,
        dueAt: task.dueAt,
      }),
      ...task.exclusions.map((exclusion) =>
        database.insert(exclusions).values({
          ...reference,
          excludedAccountId: exclusion.accountId,
          reason: exclusion.reason,
        }),
      ),
      ...task.candidates.map((candidate) =>
        database.insert(candidates).values({
          ...reference,
          candidateAccountId: candidate.accountId,
          source: candidate.source,
          evidenceContext: candidate.evidenceContext,
          evidenceKind: candidate.evidenceKind,
          evidenceId: candidate.evidenceId,
          evidenceVersion: candidate.evidenceVersion,
          eligibilityDigest: candidate.eligibilityDigest,
          eligibleFrom: candidate.eligibleFrom,
          resolvedAt: candidate.resolvedAt,
        }),
      ),
    ]
  }

  private prepareAttestation(
    workflowCase: WorkflowCaseEntity,
    task: DecisionTaskEntity,
    attestation: HumanAttestationEntity,
  ): ReadonlyArray<BatchStatement> {
    return [
      this.requireAccounts(
        [attestation.actorAccountId, attestation.representedAccountId],
        attestation.decidedAt,
      ),
      ...(attestation.delegationId === null
        ? []
        : [this.requireDelegation(workflowCase.id, attestation)]),
      this.c.var.database.insert(attestations).values({
        ...attestation,
        caseId: workflowCase.id,
        taskKey: task.key,
        round: task.round,
        proposalDigest: workflowCase.proposal.digest,
      }),
    ]
  }

  /** 案件が読んだ時のままでなければバッチを止める。 */
  private requireUnchanged(
    caseId: string,
    stored: NonNullable<WorkflowCaseEntity["stored"]>,
  ): BatchStatement {
    return abortUnless({
      database: this.c.var.database,
      condition: sql`EXISTS (SELECT 1 FROM ${cases} WHERE ${cases.id} = ${caseId} AND ${cases.status} = ${stored.status})
        AND (SELECT count(*) FROM ${tasks} WHERE ${tasks.caseId} = ${caseId})
          + (SELECT count(*) FROM ${attestations} WHERE ${attestations.caseId} = ${caseId})
          + (SELECT count(*) + count(${grants.usedAt}) FROM ${grants} WHERE ${grants.caseId} = ${caseId})
          = ${stored.entries}`,
      reason: "workflow_case_changed",
    })
  }

  /** 代理の委任が、判断する時刻に、この案件へまだ効いていなければバッチを止める。 */
  private requireDelegation(caseId: string, attestation: HumanAttestationEntity): BatchStatement {
    return abortUnless({
      database: this.c.var.database,
      condition: sql`EXISTS (
        SELECT 1 FROM system_delegations AS delegation
        JOIN system_cases AS workflow_case ON workflow_case.id = ${caseId}
        WHERE delegation.id = ${attestation.delegationId}
          AND delegation.delegator_account_id = ${attestation.representedAccountId}
          AND delegation.delegate_account_id = ${attestation.actorAccountId}
          AND delegation.revoked_at IS NULL
          AND ${new EffectiveDelegationSql().execute({ at: attestation.decidedAt })}
      )`,
      reason: "workflow_delegation_ended",
    })
  }

  /** 全員が今も有効でなければバッチを止める。`humanAt` を渡すと、その時刻にもういた人に限る。 */
  private requireAccounts(accountIds: ReadonlyArray<string>, humanAt?: Date): BatchStatement {
    return abortUnless({
      database: this.c.var.database,
      condition: sql`(SELECT count(*) FROM ${new ActiveAccountIdsSql().execute({ accountIds, humanAt })}) = ${new Set(accountIds).size}`,
      reason: "workflow_account_unavailable",
    })
  }
}
