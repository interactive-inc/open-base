import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type HumanAttestationSnapshot,
  RestoreHumanAttestationSnapshotService,
} from "@open-base/core/system/workflow/domain/services/restore-human-attestation-snapshot.service"
import { RestoreDecisionTaskSnapshotService } from "@open-base/core/system/workflow/domain/services/restore-decision-task-snapshot.service"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"
import type { PreservedRecordExecutionProofValue } from "@open-base/core/system/record/domain/values/preserved-record-execution-proof.value"
import { PreservedRecordDisclosureDeniedError } from "@open-base/core/system/record/domain/errors"
import { CanReadSystemProposalHistoryService } from "@open-base/core/system/workflow/domain/services/can-read-system-proposal-history.service"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/lib/system-feature-permission"
import { zAccountId } from "@open-base/core/system/identity/lib/account-id"
import { ReadPreservedRecordAttestationsAdapter } from "@open-base/core/system/record/infrastructure/adapters/read-preserved-record-attestations.adapter"
import { ReadPreservedRecordCandidatesAdapter } from "@open-base/core/system/record/infrastructure/adapters/read-preserved-record-candidates.adapter"
import { ReadPreservedRecordDelegationsAdapter } from "@open-base/core/system/record/infrastructure/adapters/read-preserved-record-delegations.adapter"
import { ReadPreservedRecordTasksAdapter } from "@open-base/core/system/record/infrastructure/adapters/read-preserved-record-tasks.adapter"

const canReadSystemProposalHistoryService = new CanReadSystemProposalHistoryService()

const restoreDecisionTaskSnapshotService = new RestoreDecisionTaskSnapshotService()
const restoreHumanAttestationSnapshotService = new RestoreHumanAttestationSnapshotService()

type Input = Readonly<{
  proof: PreservedRecordExecutionProofValue
  accountId: string
  permissionKeys: ReadonlySet<string>
  at: Date
}>

/** 原文の開示資格とは別に、確定した提案版の履歴と応答直前に使う検査を準備する。 */
export class ReadPreservedRecordApprovalHistoryAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async read(input: Input) {
    if (!input.permissionKeys.has(SystemFeaturePermission.PROCEDURE_READ.key)) {
      return new PreservedRecordDisclosureDeniedError()
    }

    const creator = zAccountId.safeParse(input.proof.executedByAccountId)

    if (!creator.success) {
      return new Error("record approval creator is invalid")
    }

    const guard = await new RequireSystemCaseAccess(this.c).prepare({
      caseId: input.proof.caseId,
      accountId: input.accountId,
      at: input.at,
    })

    if (guard instanceof Error) {
      return guard
    }

    const reader = new SystemProposals(this.c).withVisibility({})

    const proposal = await reader.findBySeriesVersion({
      seriesId: input.proof.proposalSeriesId,
      version: input.proof.proposalVersion,
      creatorAccountId: creator.data,
    })

    if (proposal instanceof Error) {
      return proposal
    }

    if (
      proposal === null ||
      proposal.proposalId !== input.proof.proposalId ||
      proposal.caseId !== input.proof.caseId ||
      proposal.digest !== input.proof.proposalDigest ||
      proposal.status !== "executed" ||
      proposal.updatedAt.toISOString() !== input.proof.executedAt ||
      proposal.completionOperationKey !== "system.record.preserve"
    ) {
      return new Error("record approval history does not match execution proof")
    }

    const decisions = await new ReadPreservedRecordAttestationsAdapter(this.c).read({
      caseId: input.proof.caseId,
      proposalDigest: input.proof.proposalDigest,
    })

    if (decisions instanceof Error) {
      return decisions
    }

    const evidence = await new ReadPreservedRecordCandidatesAdapter(this.c).read(input.proof.caseId)

    if (evidence instanceof Error) {
      return evidence
    }

    const taskHistory = await new ReadPreservedRecordTasksAdapter(this.c).read(input.proof)

    if (taskHistory instanceof Error) {
      return taskHistory
    }

    if (
      !canReadSystemProposalHistoryService.allows({
        permissionKeys: input.permissionKeys,
        accountId: input.accountId,
        createdByAccountId: proposal.createdByAccountId,
        attestations: decisions.attestations,
      })
    ) {
      return new PreservedRecordDisclosureDeniedError()
    }

    for (const row of [...evidence.candidates, ...evidence.exclusions]) {
      if (!taskHistory.tasks.some((task) => task.key === row.taskKey && task.round === row.round)) {
        return new Error("record candidate task is missing")
      }
    }

    for (const attestation of decisions.attestations) {
      if (
        !evidence.candidates.some(
          (candidate) =>
            candidate.taskKey === attestation.taskKey &&
            candidate.round === attestation.round &&
            candidate.accountId === attestation.representedAccountId,
        )
      ) {
        return new Error("record attestation qualification is missing")
      }
    }

    for (const task of taskHistory.tasks) {
      const candidates = evidence.candidates.filter(
        (candidate) => candidate.taskKey === task.key && candidate.round === task.round,
      )

      const exclusions = evidence.exclusions.filter(
        (exclusion) => exclusion.taskKey === task.key && exclusion.round === task.round,
      )

      const decisionTask = restoreDecisionTaskSnapshotService.restore({
        caseId: input.proof.caseId,
        key: task.key,
        round: task.round,
        candidateAccountIds: candidates.map((candidate) => candidate.accountId),
        excludedAccountIds: exclusions.map((exclusion) => exclusion.accountId),
        requiredApprovals: task.requiredApprovals,
        requiredParticipants: task.requiredParticipants,
        negativeDecisionRule: task.negativeDecisionRule,
        delegationPolicy: task.delegationPolicy,
        returnPolicy: task.returnPolicy,
        proposalDigest: task.proposalDigest,
        openedAt: task.openedAt,
        dueAt: task.dueAt,
      })

      if (decisionTask instanceof Error) {
        return decisionTask
      }

      const taskDecisions: HumanAttestationSnapshot[] = []

      for (const attestation of decisions.attestations.filter(
        (decision) => decision.taskKey === task.key && decision.round === task.round,
      )) {
        const decision = restoreHumanAttestationSnapshotService.restore(attestation)

        if (decision instanceof Error) {
          return decision
        }

        const candidate = candidates.find(
          (candidate) => candidate.accountId === decision.representedAccountId,
        )

        if (
          candidate === undefined ||
          candidate.resolvedAt > decision.decidedAt ||
          (candidate.eligibleFrom !== null && candidate.eligibleFrom > decision.decidedAt) ||
          decision.decidedAt < task.openedAt ||
          decision.decidedAt > task.closedAt ||
          exclusions.some((exclusion) => exclusion.accountId === decision.actorAccountId)
        ) {
          return new Error("record attestation does not match task eligibility")
        }

        taskDecisions.push(decision)
      }

      const outcome = decisionTask.evaluate(taskDecisions)

      if (outcome instanceof Error) {
        return outcome
      }

      if (task.outcome !== "cancelled" && outcome !== task.outcome) {
        return new Error("record task outcome does not match attestations")
      }
    }

    const delegationHistory = await new ReadPreservedRecordDelegationsAdapter(this.c).read({
      caseId: input.proof.caseId,
      subject: {
        context: "system",
        kind: "record-preservation",
        id: input.proof.recordId,
        version: "1",
      },
      procedureKey: proposal.procedureKey,
      attestations: decisions.attestations,
    })

    if (delegationHistory instanceof Error) {
      return delegationHistory
    }

    return Object.freeze({
      proposal,
      tasks: taskHistory.tasks,
      attestations: decisions.attestations,
      guard,
      attestationsGuard: decisions.guard,
      candidates: evidence.candidates,
      exclusions: evidence.exclusions,
      candidatesGuard: evidence.guard,
      delegations: delegationHistory.delegations,
      delegationsGuard: delegationHistory.guard,
      tasksGuard: taskHistory.guard,
    })
  }
}
