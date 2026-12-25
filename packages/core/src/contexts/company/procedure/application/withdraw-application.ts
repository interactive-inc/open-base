import type { ApplicationWorkflowAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/application-workflow.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"

type Deps = Readonly<{ applications: ApplicationWorkflowAdapter }>

type Props = Readonly<{
  number: number
  accountId: AccountIdValue["value"]
  withdrawnAt: Date
}>

/** 判断を待つ申請を、本人が取り下げる。承認の後の操作がある申請も、承認の前なら取り下げられる。 */
export class WithdrawApplication {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<true | ApplicationError> {
    const application = await this.deps.applications.find({ number: props.number })

    if (application instanceof ApplicationError) {
      return application
    }

    if (application === null) {
      return new NotFoundError("application not found", "application_not_found")
    }

    if (application.proposal.createdByAccountId !== props.accountId) {
      return new ForbiddenError("not the applicant", "not_applicant")
    }

    return this.deps.applications.withdraw({ application, withdrawnAt: props.withdrawnAt })
  }
}
