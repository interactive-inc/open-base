import {
  CompanyConflictError,
  CompanyOperationError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { WorkforceDayValue } from "@open-base/core/company/organization/domain/values/workforce-day.value"
import { ReadWorkforceDay } from "@open-base/core/company/organization/interface/queries/read-workforce-day"
import type { Context } from "@open-base/core/lib/database/execution-context"

/** 会社の営業日の会社の状態を返す。上長の輪のように、判断に使えない食い違いがあれば競合を返す。 */
export class ReadCanonicalOrganizationState {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(): Promise<WorkforceDayValue | CompanyOperationError> {
    const businessDate = new ResolveCompanyBusinessDateService().resolve({
      now: this.c.var.now().toISOString(),
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    if (typeof businessDate !== "string") {
      return new CompanyUnexpectedError("会社営業日を解決できません", { cause: businessDate })
    }

    const day = await new ReadWorkforceDay(this.c).execute({
      asOf: CalendarDateValue.restore(businessDate),
    })

    if (day instanceof CompanyOperationError) {
      return day
    }

    const violation = day.findViolation()

    return violation === null
      ? day
      : new CompanyConflictError("Company組織snapshotが不整合です", violation.code, {
          cause: violation,
        })
  }
}
