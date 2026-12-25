import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { ApplicationEntity } from "@open-base/core/company/procedure/domain/entities/application.entity"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"
import type { ApplicationWorkflowAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/application-workflow.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError, NotFoundError } from "@open-base/core/lib/errors"
import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"

type Deps = Readonly<{ applications: ApplicationWorkflowAdapter }>

type Props = Readonly<{
  number: number
  actor: Readonly<{ accountId: AccountIdValue["value"]; employeeId: EmployeeId }>
  action: "approve" | "reject"
  /** 判断する人が見た版と段階。読んだ後に申請が進んでいれば断る。 */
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
 * 申請を承認か却下する。同じ判断が送り直されたら、新しく残さずに今の状態を返す。承認で終わった申請の `operationKey` が
 * null でなければ、続きの操作は呼ぶ側が行う。送り直しでも返すので、操作だけが失敗したときもやり直せる。
 */
export class RecordApplicationDecision {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<
    | Readonly<{ status: ApplicationEntity["status"]; operationKey: string | null }>
    | ApplicationError
  > {
    const application = await this.deps.applications.find({ number: props.number })

    if (application instanceof ApplicationError) {
      return application
    }

    if (application === null || application.status === "withdrawn") {
      return new NotFoundError("application not found", "application_not_found")
    }

    const status = application.hasDecision({
      accountId: props.actor.accountId,
      action: props.action,
      decisionTarget: props.decisionTarget,
    })
      ? application.status
      : await this.deps.applications.decide({
          application,
          actor: props.actor,
          action: props.action,
          decisionTarget: props.decisionTarget,
          comment: props.comment,
          decidedAt: props.decidedAt,
          authoritySubject: props.authoritySubject,
        })

    return status instanceof ApplicationError
      ? status
      : { status, operationKey: application.proposal.completionOperationKey }
  }
}
