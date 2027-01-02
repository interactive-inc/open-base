import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { ApplicationEntity } from "@open-base/core/company/procedure/domain/entities/application.entity"
import { ApplicationStateValue } from "@open-base/core/company/procedure/domain/values/application-state.value"
import { ApplicationSubjectValue } from "@open-base/core/company/procedure/domain/values/application-subject.value"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"
import { PrepareProcedureDecision } from "@open-base/core/company/procedure/interface/operations/prepare-procedure-decision"
import { PrepareProcedureStart } from "@open-base/core/company/procedure/interface/operations/prepare-procedure-start"
import { isUniqueConstraintError } from "@open-base/core/lib/d1/is-unique-constraint-error"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { ApplicationError, ConflictError, UnexpectedError } from "@open-base/core/lib/errors"
import { AuthorizationRecheckFailureValue } from "@open-base/core/access/authorization/domain/values/authorization-recheck-failure.value"
import type { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { SystemProposalView } from "@open-base/core/approval/workflow/domain/values/system-proposal-view.value"
import { PrepareWorkflowCancellation } from "@open-base/core/approval/workflow/interface/operations/prepare-workflow-cancellation"
import { SaveWorkflowCase } from "@open-base/core/approval/workflow/interface/operations/save-workflow-case"
import { FindWorkflowCase } from "@open-base/core/approval/workflow/interface/queries/find-workflow-case"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"

type Person = Readonly<{ accountId: AccountIdValue["value"]; employeeId: EmployeeId }>

type SubmitProps = Readonly<{
  /** 出し直す前の申請。新しく出すときは null。 */
  previous: ApplicationEntity | null
  procedureKey: string
  completionOperationKey: string | null
  payload: unknown
  applicant: Person
  seriesId: string | null
  submittedAt: Date
}>

type DecideProps = Readonly<{
  application: ApplicationEntity
  actor: Person
  action: "approve" | "reject"
  decisionTarget: ApplicationStateValue["decisionTarget"]
  comment: string | null
  decidedAt: Date
  authoritySubject: ProcedureAuthoritySubject | null
}>

/** 会社の申請をSystemの案件として読み、変化を、実行する人の権限の確かめと監査と一緒に一つのバッチで保存する。 */
export class ApplicationWorkflowAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 申請の今の版を読む。 */
  async find(
    props: Readonly<{ number: number }>,
  ): Promise<ApplicationEntity | null | UnexpectedError> {
    return this.restore(await this.proposals().findByNumber(props.number))
  }

  /** 本人が出した申請の版を、系列で読む。ほかの人の系列は、無いのと同じに扱う。 */
  async findSubmitted(
    props: Readonly<{ seriesId: string; version: number; accountId: AccountIdValue["value"] }>,
  ): Promise<ApplicationEntity | null | UnexpectedError> {
    return this.restore(
      await this.proposals().findBySeriesVersion({
        seriesId: props.seriesId,
        version: props.version,
        creatorAccountId: props.accountId,
      }),
    )
  }

  /** 申請を手続きの今の版で出すか、前の申請を次の版で出し直し、保存した申請を返す。 */
  async submit(props: SubmitProps): Promise<ApplicationEntity | ApplicationError> {
    const started = await new PrepareProcedureStart(this.c).execute({
      procedureKey: props.procedureKey,
      completionOperationKey: props.completionOperationKey,
      body: props.payload,
      subject: null,
      seriesId: props.seriesId,
      previousCaseId: props.previous?.proposal.caseId ?? null,
      applicant: props.applicant,
      authoritySubject: null,
      startedAt: props.submittedAt,
    })

    if (started instanceof ApplicationError) {
      return started
    }

    const saved = await new SaveWorkflowCase(this.c).execute({
      before: [...this.c.var.revisions.access.guards, ...started.guards],
      statements: started.statements,
      after: this.c.var.revisions.access.audit({
        targetType: "application",
        targetId: started.workflowCase.proposal.seriesId,
        action: props.previous === null ? "application.submitted" : "application.resubmitted",
        metadata: {
          version: started.workflowCase.proposal.version,
          procedureKey: started.workflowCase.proposal.procedureKey,
          procedureRevision: started.workflowCase.proposal.procedureRevision,
        },
      }),
    })

    if (saved instanceof Error) {
      return this.refuse(
        saved,
        new ConflictError("application was submitted concurrently", "application_conflict", {
          cause: saved,
        }),
      )
    }

    const application = await this.findSubmitted({
      seriesId: started.workflowCase.proposal.seriesId,
      version: started.workflowCase.proposal.version,
      accountId: props.applicant.accountId,
    })

    return application ?? new UnexpectedError("submitted application is missing")
  }

  /** 判断を待つ申請を取り下げる。 */
  async withdraw(
    props: Readonly<{ application: ApplicationEntity; withdrawnAt: Date }>,
  ): Promise<true | ApplicationError> {
    const workflowCase = await new FindWorkflowCase(this.c).execute({
      caseId: props.application.proposal.caseId,
    })

    if (workflowCase instanceof Error || workflowCase === null) {
      return new UnexpectedError("failed to load System case", { cause: workflowCase })
    }

    const cancelled = new PrepareWorkflowCancellation(this.c).execute({
      workflowCase,
      cancelledAt: props.withdrawnAt,
    })

    if (cancelled instanceof Error) {
      return new ConflictError("application is already decided", "not_pending", {
        cause: cancelled,
      })
    }

    const saved = await new SaveWorkflowCase(this.c).execute({
      before: this.c.var.revisions.access.guards,
      statements: cancelled.statements,
      after: this.c.var.revisions.access.audit({
        targetType: "application",
        targetId: props.application.proposal.seriesId,
        action: "application.withdrawn",
        metadata: {
          number: props.application.proposal.number,
          version: props.application.proposal.version,
        },
      }),
    })

    return saved instanceof Error
      ? this.refuse(
          saved,
          new ConflictError("application is already decided", "not_pending", { cause: saved }),
        )
      : saved
  }

  /** 判断を保存し、判断した後の状態を返す。 */
  async decide(props: DecideProps): Promise<ApplicationEntity["status"] | ApplicationError> {
    const decided = await new PrepareProcedureDecision(this.c).execute({
      caseId: props.application.proposal.caseId,
      decisionPolicyJson: props.application.proposal.decisionPolicyJson,
      actor: props.actor,
      action: props.action,
      decisionTarget: props.decisionTarget,
      comment: props.comment,
      decidedAt: props.decidedAt,
      authoritySubject: props.authoritySubject,
    })

    if (decided instanceof ApplicationError) {
      return decided
    }

    const saved = await new SaveWorkflowCase(this.c).execute({
      before: [...this.c.var.revisions.access.guards, ...decided.guards],
      statements: decided.statements,
      after: this.c.var.revisions.access.audit({
        targetType: "application",
        targetId: props.application.proposal.seriesId,
        action: "application.decided",
        reasonCode: decided.action,
        metadata: {
          number: props.application.proposal.number,
          version: props.application.proposal.version,
          taskKey: props.decisionTarget.taskKey,
          round: props.decisionTarget.taskRound,
          representedAccountId: decided.representedAccountId,
          delegationId: decided.delegationId,
          status: decided.workflowCase.status,
        },
      }),
    })

    return saved instanceof Error
      ? this.refuse(
          saved,
          // ほかの人の判断が先に保存された。段階はまだ判断を待っていることがある。
          new ConflictError("application decision target changed", "decision_target_changed", {
            cause: saved,
          }),
        )
      : ApplicationStateValue.statusOf(decided.workflowCase.status)
  }

  private proposals() {
    return new SystemProposals(this.c).withVisibility({
      visibleSubject: ApplicationSubjectValue.TYPE,
    })
  }

  private async restore(
    proposal: SystemProposalView | null | Error,
  ): Promise<ApplicationEntity | null | UnexpectedError> {
    if (proposal instanceof Error) {
      return new UnexpectedError("failed to find application", { cause: proposal })
    }

    if (proposal === null) {
      return null
    }

    const decisions = await this.proposals().listAttestations(proposal.caseId)

    return decisions instanceof Error
      ? new UnexpectedError("failed to read application decisions", { cause: decisions })
      : new ApplicationEntity({ proposal, decisions })
  }

  /** 保存が止まった理由を失敗にする。読んだ後に案件が変わったか、同じ版が先に保存されていれば `changed` を返す。 */
  private refuse(failure: Error, changed: ConflictError): ApplicationError {
    if (
      isUniqueConstraintError(failure) ||
      (failure instanceof ConflictError && failure.code === "workflow_case_changed")
    ) {
      return changed
    }

    if (failure instanceof ConflictError && failure.code === "workflow_procedure_changed") {
      return new ConflictError("application template changed during the request", failure.code, {
        cause: failure,
      })
    }

    return failure instanceof ConflictError ||
      isAbortedByGuard(failure) ||
      new AuthorizationRecheckFailureValue({ cause: failure }).rejects("read")
      ? new ConflictError("Company authority changed during the request", "authority_changed", {
          cause: failure,
        })
      : new UnexpectedError("failed to save application", { cause: failure })
  }
}
