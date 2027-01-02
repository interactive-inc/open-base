import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { StepAuthoritySubjectService } from "@open-base/core/company/procedure/domain/services/step-authority-subject.service"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import type { CompanyProcedureStep } from "@open-base/core/company/procedure/domain/values/company-procedure-step.value"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"
import { ReadProcedureParticipantsAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/read-procedure-participants.adapter"
import { ResolveCompanyProcedureTaskAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/resolve-company-procedure-task.adapter"
import { RevalidateCompanyProcedureAuthority } from "@open-base/core/company/procedure/interface/queries/revalidate-company-procedure-authority"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type ApplicationError,
  ConflictError,
  ForbiddenError,
  UnexpectedError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { InvalidSystemWorkflowError } from "@open-base/core/approval/workflow/domain/errors"
import { SystemDecisionTargetValue } from "@open-base/core/approval/workflow/domain/values/system-decision-target.value"
import { PrepareWorkflowDecision } from "@open-base/core/approval/workflow/interface/operations/prepare-workflow-decision"
import { FindWorkflowCase } from "@open-base/core/approval/workflow/interface/queries/find-workflow-case"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"

type WorkflowCase = Exclude<Awaited<ReturnType<FindWorkflowCase["execute"]>>, Error | null>

type DecisionTask = NonNullable<WorkflowCase["pendingTask"]>

type Props = Readonly<{
  /** 判断する申請の案件。 */
  caseId: string
  /** 申請を出した版の、手続きの判断方針。 */
  decisionPolicyJson: string
  actor: Readonly<{ accountId: AccountIdValue["value"]; employeeId: EmployeeId }>
  /** 却下は、段階の設定が差し戻しなら、差し戻しとして記録する。 */
  action: "approve" | "reject"
  /** 判断する人が見た版と段階。 */
  decisionTarget: Readonly<{
    proposalVersion: number
    proposalDigest: string
    taskKey: string
    taskRound: number
  }>
  comment: string | null
  decidedAt: Date
  /** 判断する人の資格を、誰に対して見るか。null なら申請者。 */
  authoritySubject: ProcedureAuthoritySubject | null
}>

/**
 * 会社の手続きに沿った申請に、判断を一つ足す文を作る。判断できる人かと、今も会社の資格があるかを確かめ、段階が承認で
 * 閉じるときに開く次の段階も決める。保存はしない。返す `guards` を先頭に、業務の文と並べて `SaveWorkflowCase` で保存する。
 */
export class PrepareProcedureDecision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const workflowCase = await new FindWorkflowCase(this.c).execute({ caseId: props.caseId })

    if (workflowCase instanceof Error || workflowCase === null) {
      return new UnexpectedError("failed to load System case", { cause: workflowCase })
    }

    const task = this.requireTask(props, workflowCase)

    if (task instanceof Error) {
      return task
    }

    const policy = CompanyProcedureDecisionValue.parse(JSON.parse(props.decisionPolicyJson))

    if (policy instanceof Error) {
      return new UnexpectedError("invalid application procedure", { cause: policy })
    }

    const step = policy.workflow?.steps.find((candidate) => candidate.key === task.key)

    if (step === undefined) {
      return new ForbiddenError("decision authority is undefined", "forbidden")
    }

    const authorized = await this.authorize(props, workflowCase, policy, step, task)

    if (authorized instanceof Error) {
      return authorized
    }

    // 申請者が居ない申請を差し戻すと、直して出し直す人が居ないまま残る。
    const action: "approve" | "reject" | "return" =
      props.action === "reject" &&
      step.rejection_behavior === "return" &&
      authorized.applicant !== null
        ? "return"
        : props.action

    if (action === "return" && task.returnPolicy === "forbidden") {
      return new ForbiddenError("this decision cannot be returned", "forbidden")
    }

    if (action === "approve" && authorized.applicant === null) {
      return this.applicantInactive()
    }

    // 全員の反対でなければ却下にならない段階では、反対票でも承認に決まることがあるので、次の段階を用意しておく。
    const next =
      action === "return" || (action === "reject" && task.negativeDecisionRule === "any-reject")
        ? null
        : authorized.applicant === null
          ? this.applicantInactive()
          : await new ResolveCompanyProcedureTaskAdapter(this.c).execute({
              policy,
              payload: JSON.parse(workflowCase.proposal.bodyJson),
              applicant: authorized.applicant,
              authoritySubject: props.authoritySubject,
              priorDeciderIds: authorized.deciderIds,
              afterTaskKey: task.key,
              openedAt: props.decidedAt,
            })

    const decided = new PrepareWorkflowDecision(this.c).execute({
      workflowCase,
      taskKey: task.key,
      round: task.round,
      actorAccountId: props.actor.accountId,
      representedAccountId: authorized.representedAccountId,
      delegationId: authorized.delegationId,
      action,
      comment: props.comment,
      decidedAt: props.decidedAt,
      nextTask: next === null || next instanceof Error ? next : next.task,
    })

    if (decided instanceof Error) {
      return this.refuse(decided)
    }

    return {
      /** 記録する向き。却下を、差し戻しとして記録することがある。 */
      action,
      representedAccountId: authorized.representedAccountId,
      delegationId: authorized.delegationId,
      workflowCase: decided.workflowCase,
      statements: decided.statements,
      guards: [authorized.guard, ...(next === null || next instanceof Error ? [] : next.guards)],
    }
  }

  /** 見て決めた段階が今の段階と同じで、この人の判断がまだ入っていないことを確かめる。 */
  private requireTask(props: Props, workflowCase: WorkflowCase): DecisionTask | ConflictError {
    const latest = workflowCase.tasks.at(-1)
    const expected = SystemDecisionTargetValue.create(props.decisionTarget)

    const current = SystemDecisionTargetValue.create({
      proposalVersion: workflowCase.proposal.version,
      proposalDigest: workflowCase.proposal.digest,
      taskKey: latest?.key,
      taskRound: latest?.round,
    })

    if (expected instanceof Error || current instanceof Error || !expected.equals(current)) {
      return new ConflictError("application decision target changed", "decision_target_changed")
    }

    const task = workflowCase.pendingTask

    return task === null || task.deciderAccountIds.includes(props.actor.accountId)
      ? new ConflictError("application is already decided", "already_decided")
      : task
  }

  /** 判断する人が候補かその代理で、今も会社に居て、外す人でなく、会社の資格を持つことを確かめる。 */
  private async authorize(
    props: Props,
    workflowCase: WorkflowCase,
    policy: CompanyProcedureDecisionValue,
    step: CompanyProcedureStep,
    task: DecisionTask,
  ) {
    const candidates = task
      .candidateAccountIdsAt(props.decidedAt)
      .map((value) => new AccountIdValue({ value }).value)

    // 人と資格を読む前に固定し、読んでから保存するまでの間に会社が変われば止める。
    const guard = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      accountIds: [...candidates, props.actor.accountId, workflowCase.proposal.createdByAccountId],
      employeeCodes: policy.employeeCodes,
    })

    if (guard instanceof Error) {
      return new UnexpectedError("failed to capture Company decision authority", { cause: guard })
    }

    const representation = await this.findRepresentation(props, step, task, candidates)

    if (representation instanceof Error) {
      return representation
    }

    const priorAccountIds = workflowCase.deciderAccountIdsBefore(task.key)

    const deciderAccountIds = [
      ...priorAccountIds,
      ...task.deciderAccountIds,
      props.actor.accountId,
      representation.accountId,
    ]

    const participants = await new ReadProcedureParticipantsAdapter(this.c).execute({
      accountIds: [workflowCase.proposal.createdByAccountId, ...deciderAccountIds],
      at: props.decidedAt,
    })

    if (participants instanceof Error) {
      return new UnexpectedError("failed to resolve workflow participants", { cause: participants })
    }

    const actor = participants.get(props.actor.accountId)
    const represented = participants.get(representation.accountId)

    if (actor?.id !== props.actor.employeeId || represented === undefined) {
      return new ForbiddenError("decision authority is no longer active", "forbidden")
    }

    // 会社の写しが更新される前や、アカウントの対応を付け替えた後も、前の人や雇用の委任は使えない。
    if (representation.delegatedAt !== null) {
      const pair = [props.actor.accountId, representation.accountId]

      const original = await new ReadProcedureParticipantsAdapter(this.c).execute({
        accountIds: pair,
        at: representation.delegatedAt,
      })

      if (original instanceof Error) {
        return new UnexpectedError("failed to resolve delegation participants", { cause: original })
      }

      if (
        pair.some(
          (id) =>
            original.get(id)?.id !== participants.get(id)?.id ||
            original.get(id)?.employment?.id !== participants.get(id)?.employment?.id,
        )
      ) {
        return new ForbiddenError("delegation no longer applies", "forbidden")
      }
    }

    // 退職した人の申請では null になる。
    const applicant = participants.get(workflowCase.proposal.createdByAccountId) ?? null

    const employeeIdsOf = (accountIds: ReadonlyArray<string>) =>
      accountIds.flatMap((accountId) => participants.get(accountId)?.id ?? [])

    const authoritySubject = new StepAuthoritySubjectService().resolve({
      step,
      applicantId: applicant?.id ?? null,
      authoritySubject: props.authoritySubject,
      priorDeciderIds: employeeIdsOf(priorAccountIds),
    })

    if (
      authoritySubject.excludedEmployeeIds.has(actor.id) ||
      authoritySubject.excludedEmployeeIds.has(represented.id)
    ) {
      return new ForbiddenError("excluded from deciding this application", "forbidden")
    }

    // 上長のように申請者から決まる資格は、申請者が居ないと確かめ直せない。その申請は却下して片付けるだけになるので、
    // 段階を開いた時に固定した候補の判断を認める。
    const isQualified =
      (applicant === null && props.authoritySubject === null) ||
      (await new RevalidateCompanyProcedureAuthority(this.c).execute({
        step,
        task,
        payload: JSON.parse(workflowCase.proposal.bodyJson),
        representedAccountId: representation.accountId,
        authoritySubject,
        decidedAt: props.decidedAt,
      }))

    if (isQualified !== true) {
      return new ForbiddenError("decision authority no longer applies", "forbidden", {
        cause: isQualified === false ? undefined : isQualified,
      })
    }

    return {
      guard,
      applicant,
      representedAccountId: representation.accountId,
      delegationId: representation.delegationId,
      deciderIds: employeeIdsOf(deciderAccountIds),
    }
  }

  /** 候補なら本人として、候補でなければ、まだ判断していない候補の代理として判断する。 */
  private async findRepresentation(
    props: Props,
    step: CompanyProcedureStep,
    task: DecisionTask,
    candidates: ReadonlyArray<AccountIdValue["value"]>,
  ): Promise<
    | Readonly<{
        accountId: AccountIdValue["value"]
        delegationId: string | null
        delegatedAt: Date | null
      }>
    | ApplicationError
  > {
    if (candidates.includes(props.actor.accountId)) {
      return { accountId: props.actor.accountId, delegationId: null, delegatedAt: null }
    }

    if (!step.allow_delegation || task.delegationPolicy === "forbidden") {
      return new ForbiddenError("workflow step does not allow delegation", "forbidden")
    }

    const delegation = await new SystemProposals(this.c).withVisibility({}).findDelegation({
      caseId: props.caseId,
      taskKey: task.key,
      round: task.round,
      actorAccountId: props.actor.accountId,
      candidateAccountIds: candidates.filter(
        (accountId) => !task.deciderAccountIds.includes(accountId),
      ),
      at: props.decidedAt,
    })

    if (delegation instanceof Error) {
      return new UnexpectedError("failed to resolve delegation", { cause: delegation })
    }

    return delegation === null
      ? new ForbiddenError("not eligible to decide application", "forbidden")
      : {
          accountId: delegation.representedAccountId,
          delegationId: delegation.id,
          delegatedAt: delegation.createdAt,
        }
  }

  private applicantInactive(): ConflictError {
    return new ConflictError("application owner is no longer an employee", "applicant_inactive")
  }

  /** Systemが判断を断った理由を、呼ぶ業務が返せる失敗にする。 */
  private refuse(refusal: InvalidSystemWorkflowError): ApplicationError {
    if (refusal.reason === "next_task_unresolved") {
      return refusal.cause instanceof ConflictError
        ? refusal.cause
        : new UnprocessableError("next workflow step cannot be resolved", "workflow_unresolvable", {
            cause: refusal,
          })
    }

    return ["invalid_transition", "duplicate_attestation", "ineligible_decider"].includes(
      refusal.reason,
    )
      ? new ConflictError("application is already decided", "already_decided", { cause: refusal })
      : new UnexpectedError("invalid System decision", { cause: refusal })
  }
}
