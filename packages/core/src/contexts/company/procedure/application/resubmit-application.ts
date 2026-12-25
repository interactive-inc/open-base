import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { ApplicationEntity } from "@open-base/core/company/procedure/domain/entities/application.entity"
import type { ApplicationWorkflowAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/application-workflow.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"

type Deps = Readonly<{ applications: ApplicationWorkflowAdapter }>

type Props = Readonly<{
  number: number
  payload: unknown
  applicant: Readonly<{ accountId: AccountIdValue["value"]; employeeId: EmployeeId }>
  resubmittedAt: Date
}>

/** 差し戻された申請を、本人が直して次の版で出し直す。段階と判断者は、手続きの今の版で決め直す。 */
export class ResubmitApplication {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ApplicationEntity | ApplicationError> {
    const application = await this.deps.applications.find({ number: props.number })

    if (application instanceof ApplicationError) {
      return application
    }

    if (application === null) {
      return new NotFoundError("application not found", "application_not_found")
    }

    if (application.proposal.createdByAccountId !== props.applicant.accountId) {
      return new ForbiddenError("not the applicant", "not_applicant")
    }

    // 本文は作った業務が確かめているので、利用者が書いた本文で出し直させない。
    if (application.proposal.completionOperationKey !== null) {
      return new ConflictError(
        "system application must use its dedicated route",
        "system_template_requires_dedicated_route",
      )
    }

    if (application.proposal.status !== "returned") {
      return new ConflictError("application is not returned", "not_returned")
    }

    return this.deps.applications.submit({
      previous: application,
      procedureKey: application.proposal.procedureKey,
      completionOperationKey: null,
      payload: props.payload,
      applicant: props.applicant,
      seriesId: null,
      submittedAt: props.resubmittedAt,
    })
  }
}
