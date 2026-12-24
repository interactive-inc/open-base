import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"
import { RevalidateSystemExecutionAttestations } from "@open-base/core/system/workflow/interface/queries/revalidate-system-execution-attestations"
import { ResolveLiveEmployeeAccess } from "@open-base/core/company/workforce/interface/queries/resolve-live-employee-access"
import { ReadAccountEmployeeLink } from "@open-base/core/company/profile/interface/queries/read-account-employee-link"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import {
  CompanyForbiddenError,
  CompanyOperationError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { RevalidateCompanyProcedureAuthority } from "@open-base/core/company/organization/interface/queries/revalidate-company-procedure-authority"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"

type Input = Readonly<{
  applicationId: number
  expectedCaseId: string
  expectedSeriesId: string
  expectedProposalDigest: string
  expectedPayload: unknown
  completionOperationKey: string
  subjectEmployeeId: EmployeeId | null
  targetDepartmentCode: string | null
  excludedEmployeeIds: ReadonlySet<EmployeeId>
  executorAccountId: AccountIdValue["value"]
  executorEmployeeId: EmployeeId
  executedAt: Date
}>

/** 承認された業務内容と、全段階の現在の会社資格を実行へ結び付ける。 */
export class RevalidateCompanyProcedureExecution {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(input: Input): Promise<ReadonlyArray<D1PreparedStatement> | CompanyOperationError> {
    return this.prepareEvidence(input, true)
  }

  private async prepareEvidence(
    input: Omit<Input, "executorEmployeeId"> & Readonly<{ executorEmployeeId?: EmployeeId }>,
    executorMustApprove: boolean,
  ): Promise<ReadonlyArray<D1PreparedStatement> | CompanyOperationError> {
    const proposal = await new SystemProposals(this.c)
      .withVisibility({})
      .findByNumber(input.applicationId)

    if (proposal instanceof Error) {
      return new CompanyUnexpectedError("承認証跡を取得できません", { cause: proposal })
    }

    const payload = CanonicalSystemJsonValue.create(input.expectedPayload)

    if (
      proposal === null ||
      payload instanceof Error ||
      proposal.status !== "approved" ||
      proposal.caseId !== input.expectedCaseId ||
      proposal.seriesId !== input.expectedSeriesId ||
      proposal.digest !== input.expectedProposalDigest ||
      !this.hasSameBody(proposal.bodyJson, payload) ||
      proposal.completionOperationKey !== input.completionOperationKey
    ) {
      return new CompanyForbiddenError("承認された業務内容を確認できません")
    }

    const policy = this.parsePolicy(proposal.decisionPolicyJson)

    if (policy instanceof Error || policy.workflow === null) {
      return new CompanyForbiddenError("承認規程を確認できません")
    }

    const evidence = await new RevalidateSystemExecutionAttestations(this.c).prepare({
      caseId: proposal.caseId,
      executedAt: input.executedAt,
    })

    if (evidence instanceof Error) {
      return new CompanyUnexpectedError("人の承認証跡を取得できません", { cause: evidence })
    }

    const guard = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      accountIds: [
        input.executorAccountId,
        proposal.createdByAccountId,
        ...evidence.attestations.flatMap((attestation) => [
          attestation.actorAccountId,
          attestation.representedAccountId,
        ]),
      ],
      employeeCodes: policy.workflow.steps.flatMap((step) =>
        [...step.approvers, ...step.escalation_approvers].flatMap((selector) =>
          selector.type === "employee" ? [selector.employee_code] : [],
        ),
      ),
    })

    if (guard instanceof Error) {
      return new CompanyUnexpectedError("会社資格を固定できません", { cause: guard })
    }

    const excluded = input.excludedEmployeeIds
    const latestTasks = new Map(evidence.tasks.map((task) => [task.key, task]))

    if (
      latestTasks.size === 0 ||
      policy.workflow.steps.some(
        (step) => step.conditions.length === 0 && !latestTasks.has(step.key),
      )
    ) {
      return new CompanyForbiddenError("必要な承認段階がありません")
    }

    const validExecutors = new Set<AccountIdValue["value"]>()

    for (const task of latestTasks.values()) {
      const step = policy.workflow.steps.find((candidate) => candidate.key === task.key)

      if (
        step === undefined ||
        task.outcome !== "approved" ||
        task.closedAt === null ||
        task.closedAt > input.executedAt
      ) {
        return new CompanyForbiddenError("承認段階が完了していません")
      }

      const approvals = new Set<EmployeeId>()
      const participants = new Set<EmployeeId>()
      const actors = new Set<EmployeeId>()

      for (const attestation of evidence.attestations.filter(
        (candidate) => candidate.taskKey === task.key && candidate.round === task.round,
      )) {
        const actor = await this.activeEmployee(attestation.actorAccountId, input.executedAt)

        const represented = await this.activeEmployee(
          attestation.representedAccountId,
          input.executedAt,
        )

        if (actor instanceof Error || represented instanceof Error) {
          return new CompanyUnexpectedError("承認者の在籍を確認できません")
        }

        if (
          actor === null ||
          represented === null ||
          excluded.has(actor) ||
          excluded.has(represented)
        ) {
          continue
        }

        if (
          attestation.delegationId !== null &&
          (task.delegationPolicy === "forbidden" || !step.allow_delegation)
        ) {
          continue
        }

        const qualified = await new RevalidateCompanyProcedureAuthority(this.c).revalidate({
          step,
          task,
          payload: input.expectedPayload,
          representedAccountId: attestation.representedAccountId,
          subjectEmployeeId: input.subjectEmployeeId,
          targetDepartmentCode: input.targetDepartmentCode,
          excludedEmployeeIds: input.excludedEmployeeIds,
          dueAt: task.dueAt,
          decidedAt: input.executedAt,
        })

        if (qualified instanceof Error) {
          return new CompanyForbiddenError("実行時点の承認資格を確認できません", "forbidden", {
            cause: qualified,
          })
        }

        if (!qualified || actors.has(actor) || participants.has(represented)) {
          continue
        }

        if (
          attestation.action === "return" ||
          (attestation.action === "reject" && task.negativeDecisionRule === "any-reject")
        ) {
          return new CompanyForbiddenError("有効な否定判断があります")
        }

        actors.add(actor)
        participants.add(represented)

        if (attestation.action === "approve") {
          approvals.add(represented)
          validExecutors.add(attestation.actorAccountId)
        }
      }

      if (
        approvals.size < task.requiredApprovals ||
        participants.size < task.requiredParticipants
      ) {
        return new CompanyForbiddenError("実行時点で承認の必要人数を満たしません")
      }
    }

    if (executorMustApprove) {
      const executor = await this.activeEmployee(input.executorAccountId, input.executedAt)

      if (executor !== input.executorEmployeeId || !validExecutors.has(input.executorAccountId)) {
        return new CompanyForbiddenError("有効な承認者だけが業務の実行を確定できます")
      }
    }

    return [guard, evidence.guard]
  }

  /** 本文は出した形のまま保存されているので、キーの順をそろえてから比べる。 */
  private hasSameBody(bodyJson: string, expected: CanonicalSystemJsonValue): boolean {
    const body = CanonicalSystemJsonValue.create(JSON.parse(bodyJson))

    return !(body instanceof Error) && body.equals(expected)
  }

  private parsePolicy(value: string) {
    try {
      const input: unknown = JSON.parse(value)

      return CompanyProcedureDecisionValue.parse(input)
    } catch (cause) {
      return new Error("invalid Company procedure policy", { cause })
    }
  }

  private async activeEmployee(
    accountId: AccountIdValue["value"],
    executedAt: Date,
  ): Promise<EmployeeId | null | Error> {
    const links = await new ReadAccountEmployeeLink({
      ...this.c,
      var: { ...this.c.var, now: () => executedAt },
    }).find({
      kind: "by_account",
      accountId: WorkforceIdValue.restoreOpaque("system_account", accountId),
    })

    if (!links.ok) {
      return new Error("Company Account link is unavailable", { cause: links.cause })
    }

    if (links.records.length !== 1) {
      return null
    }

    const employeeId = links.records[0]?.link.employeeId

    if (employeeId === undefined) {
      return null
    }

    const access = await new ResolveLiveEmployeeAccess({
      ...this.c,
      var: { ...this.c.var, now: () => executedAt },
    }).resolveLiveEmployeeAccess(employeeId)

    if (access instanceof Error) {
      return access
    }

    return access?.status === "ACTIVE" ? employeeId : null
  }
}
