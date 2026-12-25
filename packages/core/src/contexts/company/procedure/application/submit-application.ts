import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { ApplicationEntity } from "@open-base/core/company/procedure/domain/entities/application.entity"
import type { ApplicationWorkflowAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/application-workflow.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"

type Deps = Readonly<{ applications: ApplicationWorkflowAdapter }>

type Props = Readonly<{
  procedureKey: string
  /** 呼ぶ側が承認の後に行う操作。普通の申請では null。違う操作の手続きは断る。 */
  completionOperationKey: string | null
  /** 承認の後の操作がある手続きの本文は、呼ぶ側が確かめてから渡す。普通の申請は様式で確かめる。 */
  payload: unknown
  applicant: Readonly<{ accountId: AccountIdValue["value"]; employeeId: EmployeeId }>
  /** 新しい申請の系列。渡すと、同じ系列で送り直したときに先の申請を返す。null なら採番する。 */
  seriesId: string | null
  submittedAt: Date
}>

/** 会社の手続きに沿って、本人の申請を出す。 */
export class SubmitApplication {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ApplicationEntity | ApplicationError> {
    const submitted =
      props.seriesId === null
        ? null
        : await this.deps.applications.findSubmitted({
            seriesId: props.seriesId,
            version: 1,
            accountId: props.applicant.accountId,
          })

    if (submitted instanceof ApplicationError) {
      return submitted
    }

    if (submitted !== null) {
      return submitted.proposal.completionOperationKey === props.completionOperationKey
        ? submitted
        : new ConflictError("application series is already used", "application_conflict")
    }

    return this.deps.applications.submit({
      previous: null,
      procedureKey: props.procedureKey,
      completionOperationKey: props.completionOperationKey,
      payload: props.payload,
      applicant: props.applicant,
      seriesId: props.seriesId,
      submittedAt: props.submittedAt,
    })
  }
}
