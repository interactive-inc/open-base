import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { FindWorkflowCase } from "@open-base/core/approval/workflow/interface/queries/find-workflow-case"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"
import { RevalidateSystemExecutionAttestations } from "@open-base/core/approval/workflow/interface/queries/revalidate-system-execution-attestations"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { StepAuthoritySubjectService } from "@open-base/core/company/procedure/domain/services/step-authority-subject.service"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"
import { ReadProcedureParticipantsAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/read-procedure-participants.adapter"
import {
  CompanyForbiddenError,
  CompanyOperationError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { RevalidateCompanyProcedureAuthority } from "@open-base/core/company/procedure/interface/queries/revalidate-company-procedure-authority"
import { CanonicalSystemJsonValue } from "@open-base/core/approval/workflow/domain/values/canonical-system-json.value"

type Props = Readonly<{
  applicationId: number
  expectedCaseId: string
  expectedSeriesId: string
  expectedProposalDigest: string
  expectedPayload: unknown
  completionOperationKey: string
  /** 判断のときと同じ相手に対して、資格を見直す。 */
  authoritySubject: ProcedureAuthoritySubject
  executor: Readonly<{ accountId: AccountIdValue["value"]; employeeId: EmployeeId }>
  executedAt: Date
}>

/** 承認された業務内容と、全段階の現在の会社資格を実行へ結び付ける。 */
export class RevalidateCompanyProcedureExecution {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ReadonlyArray<D1PreparedStatement> | CompanyOperationError> {
    const proposal = await new SystemProposals(this.c)
      .withVisibility({})
      .findByNumber(props.applicationId)

    if (proposal instanceof Error) {
      return new CompanyUnexpectedError("承認証跡を取得できません", { cause: proposal })
    }

    const payload = CanonicalSystemJsonValue.create(props.expectedPayload)

    if (
      proposal === null ||
      payload instanceof Error ||
      proposal.status !== "approved" ||
      proposal.caseId !== props.expectedCaseId ||
      proposal.seriesId !== props.expectedSeriesId ||
      proposal.digest !== props.expectedProposalDigest ||
      !this.hasSameBody(proposal.bodyJson, payload) ||
      proposal.completionOperationKey !== props.completionOperationKey
    ) {
      return new CompanyForbiddenError("承認された業務内容を確認できません")
    }

    const policy = this.parsePolicy(proposal.decisionPolicyJson)

    if (policy instanceof Error || policy.workflow === null) {
      return new CompanyForbiddenError("承認規程を確認できません")
    }

    const evidence = await new RevalidateSystemExecutionAttestations(this.c).prepare({
      caseId: proposal.caseId,
      executedAt: props.executedAt,
    })

    if (evidence instanceof Error) {
      return new CompanyUnexpectedError("人の承認証跡を取得できません", { cause: evidence })
    }

    const workflowCase = await new FindWorkflowCase(this.c).execute({ caseId: proposal.caseId })

    if (workflowCase instanceof Error || workflowCase === null) {
      return new CompanyUnexpectedError("承認の段階を取得できません", { cause: workflowCase })
    }

    const accountIds = [
      props.executor.accountId,
      proposal.createdByAccountId,
      ...workflowCase.tasks.flatMap((task) => task.deciderAccountIds),
    ].map((value) => new AccountIdValue({ value }).value)

    const guard = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      accountIds,
      employeeCodes: policy.employeeCodes,
    })

    if (guard instanceof Error) {
      return new CompanyUnexpectedError("会社資格を固定できません", { cause: guard })
    }

    // 承認した後に休職した人の承認も、判断したときと同じように認める。
    const employees = await new ReadProcedureParticipantsAdapter(this.c).execute({
      accountIds,
      at: props.executedAt,
    })

    if (employees instanceof Error) {
      return new CompanyUnexpectedError("承認者の在籍を確認できません", { cause: employees })
    }

    const latestTasks = new Map(workflowCase.tasks.map((task) => [task.key, task]))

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
        task.closedAt > props.executedAt
      ) {
        return new CompanyForbiddenError("承認段階が完了していません")
      }

      // 段階を開いたときと同じ人を外す。違う人を外すと、責任者の決め方が変わったと誤って断る。
      const authoritySubject = new StepAuthoritySubjectService().resolve({
        step,
        applicantId: employees.get(proposal.createdByAccountId)?.id ?? null,
        authoritySubject: props.authoritySubject,
        priorDeciderIds: workflowCase
          .deciderAccountIdsBefore(task.key)
          .flatMap((accountId) => employees.get(accountId)?.id ?? []),
      })

      const approvals = new Set<EmployeeId>()
      const participants = new Set<EmployeeId>()
      const actors = new Set<EmployeeId>()

      for (const attestation of evidence.attestations.filter(
        (candidate) => candidate.taskKey === task.key && candidate.round === task.round,
      )) {
        const actor = employees.get(attestation.actorAccountId)?.id
        const represented = employees.get(attestation.representedAccountId)?.id

        if (
          actor === undefined ||
          represented === undefined ||
          authoritySubject.excludedEmployeeIds.has(actor) ||
          authoritySubject.excludedEmployeeIds.has(represented)
        ) {
          continue
        }

        if (
          attestation.delegationId !== null &&
          (task.delegationPolicy === "forbidden" || !step.allow_delegation)
        ) {
          continue
        }

        const qualified = await new RevalidateCompanyProcedureAuthority(this.c).execute({
          step,
          task,
          payload: props.expectedPayload,
          representedAccountId: attestation.representedAccountId,
          authoritySubject,
          decidedAt: props.executedAt,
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

    if (
      employees.get(props.executor.accountId)?.id !== props.executor.employeeId ||
      !validExecutors.has(props.executor.accountId)
    ) {
      return new CompanyForbiddenError("有効な承認者だけが業務の実行を確定できます")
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
}
