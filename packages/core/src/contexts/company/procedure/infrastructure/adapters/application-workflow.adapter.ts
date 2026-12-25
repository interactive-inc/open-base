import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { ApplicationEntity } from "@open-base/core/company/procedure/domain/entities/application.entity"
import { ApplicationStateValue } from "@open-base/core/company/procedure/domain/values/application-state.value"
import { ApplicationSubjectValue } from "@open-base/core/company/procedure/domain/values/application-subject.value"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"
import { PrepareProcedureDecision } from "@open-base/core/company/procedure/interface/operations/prepare-procedure-decision"
import { isUniqueConstraintError } from "@open-base/core/lib/d1/is-unique-constraint-error"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { ApplicationError, ConflictError, UnexpectedError } from "@open-base/core/lib/errors"
import { AuthorizationRecheckFailureValue } from "@open-base/core/system/authorization/domain/values/authorization-recheck-failure.value"
import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { SaveWorkflowCase } from "@open-base/core/system/workflow/interface/operations/save-workflow-case"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"

type Person = Readonly<{ accountId: AccountIdValue["value"]; employeeId: EmployeeId }>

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

    return failure instanceof ConflictError ||
      isAbortedByGuard(failure) ||
      new AuthorizationRecheckFailureValue({ cause: failure }).rejects("read")
      ? new ConflictError("Company authority changed during the request", "authority_changed", {
          cause: failure,
        })
      : new UnexpectedError("failed to save application", { cause: failure })
  }
}
