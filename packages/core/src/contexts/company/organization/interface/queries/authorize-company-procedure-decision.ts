import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { OpenTaskApprovalGuard } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import {
  CompanyConflictError,
  CompanyForbiddenError,
  CompanyUnexpectedError,
  CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { RevalidateCompanyProcedureAuthority } from "@open-base/core/company/organization/interface/queries/revalidate-company-procedure-authority"
import { ResolveCompanyProcedureTask } from "@open-base/core/company/organization/interface/queries/resolve-company-procedure-task"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/workflow/system-proposal-view.value"
import { SystemDecisionTargetValue } from "@open-base/core/system/workflow/domain/values/workflow/system-decision-target.value"
import { DecisionTaskService } from "@open-base/core/system/workflow/domain/services/decision-task.service"
import type { SystemDecisionTaskBundle } from "@open-base/core/system/workflow/domain/values/workflow/system-decision-task-bundle.value"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { systemCaseIdSchema } from "@open-base/core/system/workflow/lib/cases/system-case"

const decisionTaskService = new DecisionTaskService()

type Props = Readonly<{
  proposal: SystemProposalView
  decisionTarget: Readonly<{
    proposalVersion: number
    proposalDigest: string
    taskKey: string
    taskRound: number
  }>
  actorAccountId: AccountId
  actorEmployeeId: EmployeeId
  subjectEmployeeId: EmployeeId | null
  targetDepartmentCode: string | null
  excludedEmployeeIds: ReadonlySet<EmployeeId>
  action: "approve" | "reject"
  decidedAt: Date
}>

/** 表示した判断対象と現在の会社資格から、判断者・委任・次の段階を固定する。 */
export class AuthorizeCompanyProcedureDecision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const proposal = props.proposal
    const expected = SystemDecisionTargetValue.create(props.decisionTarget)

    const current = SystemDecisionTargetValue.create({
      proposalVersion: proposal.version,
      proposalDigest: proposal.digest,
      taskKey: proposal.currentTaskKey,
      taskRound: proposal.currentTaskRound,
    })

    if (
      proposal.status !== "pending" ||
      expected instanceof Error ||
      current instanceof Error ||
      !expected.equals(current)
    ) {
      return new CompanyConflictError("判断対象が更新されています", "decision_target_changed")
    }

    if (proposal.currentTaskKey === null || proposal.currentTaskRound === null) {
      return new CompanyConflictError("判断段階がありません", "decision_target_changed")
    }

    const parsed = this.parse(proposal)

    if (parsed instanceof CompanyOperationError) {
      return parsed
    }

    const policy = parsed.policy

    const step = policy.workflow?.steps.find(
      (candidate) => candidate.key === proposal.currentTaskKey,
    )

    if (step === undefined) {
      return new CompanyForbiddenError("判断資格が定義されていません")
    }

    const query = new OpenSystemProposals(this.c).withVisibility({})
    const tasks = await query.listTasks(proposal.caseId)

    if (tasks instanceof Error) {
      return new CompanyUnexpectedError("判断段階を取得できません", { cause: tasks })
    }

    const task = tasks.find(
      (candidate) =>
        candidate.key === proposal.currentTaskKey && candidate.round === proposal.currentTaskRound,
    )

    if (task === undefined) {
      return new CompanyConflictError("判断段階がありません", "decision_changed")
    }

    const candidates = await query.listTaskCandidateAccountIds({
      caseId: proposal.caseId,
      taskKey: task.key,
      round: task.round,
      at: props.decidedAt,
    })

    if (candidates instanceof Error) {
      return new CompanyUnexpectedError("判断候補を取得できません", { cause: candidates })
    }

    const guard = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      accountIds: [...candidates, props.actorAccountId, proposal.createdByAccountId],
      employeeCodes: (policy.workflow?.steps ?? []).flatMap((stage) =>
        [...stage.approvers, ...stage.escalation_approvers].flatMap((selector) =>
          selector.type === "employee" ? [selector.employee_code] : [],
        ),
      ),
    })

    if (guard instanceof Error) {
      return new CompanyUnexpectedError("会社資格を固定できません", { cause: guard })
    }

    const attestations = await query.listAttestations(proposal.caseId)

    if (attestations instanceof Error) {
      return new CompanyUnexpectedError("判断履歴を取得できません", { cause: attestations })
    }

    // 新規判断だけ未判断の委任元を選び、再送で使う元の委任の照合は変えない。
    const decidedAccountIds = new Set(
      attestations
        .filter(
          (attestation) => attestation.taskKey === task.key && attestation.round === task.round,
        )
        .map((attestation) => attestation.representedAccountId),
    )

    const delegation = candidates.includes(props.actorAccountId)
      ? null
      : await query.findDelegation({
          caseId: proposal.caseId,
          taskKey: task.key,
          round: task.round,
          actorAccountId: props.actorAccountId,
          candidateAccountIds: candidates.filter((accountId) => !decidedAccountIds.has(accountId)),
          at: props.decidedAt,
        })

    if (delegation instanceof Error) {
      return new CompanyUnexpectedError("委任を取得できません", { cause: delegation })
    }

    if (
      !candidates.includes(props.actorAccountId) &&
      (delegation === null || !step.allow_delegation || task.delegationPolicy === "forbidden")
    ) {
      return new CompanyForbiddenError("この段階の判断資格がありません")
    }

    const representedAccountId = delegation?.representedAccountId ?? props.actorAccountId

    const directory = new OpenCompanyEmployeeDirectory({
      env: this.c.env,
      var: { ...this.c.var, now: () => props.decidedAt },
    })

    const people = await directory.findForAccountIds([
      ...new Set([props.actorAccountId, representedAccountId, proposal.createdByAccountId]),
    ])

    if (people instanceof Error) {
      return new CompanyUnexpectedError("判断者の在籍を取得できません", { cause: people })
    }

    const actor = people.find((person) => person.accountId === props.actorAccountId)?.employee
    const represented = people.find((person) => person.accountId === representedAccountId)?.employee

    const applicant = people.find(
      (person) => person.accountId === proposal.createdByAccountId,
    )?.employee

    if (
      actor?.id !== props.actorEmployeeId ||
      actor.employment?.status !== "ACTIVE" ||
      represented?.employment?.status !== "ACTIVE" ||
      props.excludedEmployeeIds.has(actor.id) ||
      props.excludedEmployeeIds.has(represented.id)
    ) {
      return new CompanyForbiddenError("現在の判断者資格を確認できません")
    }

    if (applicant?.employment === null || applicant === undefined) {
      return new CompanyForbiddenError("申請者を確認できません")
    }

    const qualified = await new RevalidateCompanyProcedureAuthority(this.c).revalidate({
      step,
      task,
      payload: parsed.payload,
      representedAccountId,
      subjectEmployeeId: props.subjectEmployeeId,
      targetDepartmentCode: props.targetDepartmentCode,
      excludedEmployeeIds: props.excludedEmployeeIds,
      dueAt: task.dueAt,
      decidedAt: props.decidedAt,
    })

    if (qualified !== true) {
      return new CompanyForbiddenError("会社上の判断資格がありません")
    }

    const action =
      props.action === "reject" && step.rejection_behavior === "return" ? "return" : props.action

    if (action === "return" && task.returnPolicy === "forbidden") {
      return new CompanyForbiddenError("差戻しは許可されていません")
    }

    const caseId = systemCaseIdSchema.safeParse(proposal.caseId)

    if (!caseId.success) {
      return new CompanyUnexpectedError("案件IDが不正です")
    }

    let nextTask: SystemDecisionTaskBundle | null = null
    let nextGuards: ReadonlyArray<D1PreparedStatement> = []

    // 保存時の票集計で承認に変わる反対票にも、次段階を用意しておく。
    if (
      action === "approve" ||
      (action === "reject" && task.negativeDecisionRule === "approval-impossible")
    ) {
      const approvalTask = { caseId: proposal.caseId, taskKey: task.key, round: task.round }

      const next = await new ResolveCompanyProcedureTask(this.c).resolveCompanyProcedureTask({
        approvalTask,
        policy,
        payload: parsed.payload,
        activatedAt: props.decidedAt,
        afterTaskKey: task.key,
        applicant: {
          employeeId: applicant.id,
          employeeCode: applicant.employeeCode,
          employmentStatus: applicant.employment.status,
          organizationUnitId: applicant.primaryAssignment?.organizationUnitId ?? null,
          organizationUnitCode: applicant.primaryAssignment?.organizationUnitCode ?? null,
          organizationUnitName: applicant.primaryAssignment?.organizationUnitName ?? null,
          positionTitle: applicant.primaryAssignment?.positionTitle ?? null,
        },
        authoritySubjectEmployeeId: props.subjectEmployeeId,
        targetDepartmentCode: props.targetDepartmentCode,
        excludedEmployeeIds: props.excludedEmployeeIds,
      })

      if (next instanceof Error) {
        nextGuards = [
          new OpenTaskApprovalGuard(this.c)
            .withAuthorization({ approvalTask })
            .prepare(sql`SELECT json_extract('{}','next_decision_task_unavailable')`),
        ]
      } else if (next !== null) {
        const bundle = decisionTaskService.create({
          task: next.task,
          caseId: caseId.data,
          createdByAccountId: proposal.createdByAccountId,
          proposalDigest: proposal.digest,
        })

        if (bundle instanceof Error) {
          nextGuards = [
            new OpenTaskApprovalGuard(this.c)
              .withAuthorization({ approvalTask })
              .prepare(sql`SELECT json_extract('{}','next_decision_task_unavailable')`),
          ]
        } else {
          nextTask = bundle
          nextGuards = next.guards
        }
      }
    }

    return {
      caseId: caseId.data,
      taskKey: task.key,
      round: task.round,
      actorAccountId: props.actorAccountId,
      representedAccountId,
      delegationId: delegation?.id ?? null,
      action,
      proposalDigest: proposal.digest,
      nextTask,
      guards: [guard],
      approvalGuards: nextGuards,
    }
  }

  private parse(proposal: SystemProposalView) {
    try {
      const policy = CompanyProcedureDecisionValue.parse(JSON.parse(proposal.decisionPolicyJson))
      const payload: unknown = JSON.parse(proposal.bodyJson)

      return policy instanceof Error
        ? new CompanyForbiddenError("承認規程が不正です")
        : { policy, payload }
    } catch (cause) {
      return new CompanyUnexpectedError("承認規程を取得できません", { cause })
    }
  }
}
