import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyReportingRelationsReadAdapter } from "@open-base/core/company/organization/infrastructure/adapters/workforce/company-reporting-relations-read.adapter"
import { ReadOrganizationWorkforceState } from "@open-base/core/company/organization/lib/workforce/read-organization-workforce-state"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadOrganizationWorkforceSnapshot } from "@open-base/core/company/organization/interface/queries/read-organization-workforce-snapshot"
import {
  CompanyConflictError,
  CompanyUnavailableError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"

export class ReadCanonicalOrganizationStateAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 既存App向けに、会社営業日時点の検証済みcanonical Company snapshotを一度だけ読む。 */
  async readCanonicalOrganizationState(asOf?: CalendarDate) {
    const businessDate =
      asOf ??
      new ResolveCompanyBusinessDateService().resolve({
        now: this.c.var.now().toISOString(),
        timeZone: this.c.env.COMPANY_TIME_ZONE,
      })

    if (typeof businessDate !== "string") {
      return new CompanyUnexpectedError("会社営業日を解決できません", { cause: businessDate })
    }

    const result = await new ReadOrganizationWorkforceState({
      organization: new ReadOrganizationUnits(this.c),
      workforce: new ReadOrganizationWorkforceSnapshot(this.c),
      reporting: new CompanyReportingRelationsReadAdapter(this.c),
    }).execute({ asOf: CalendarDateValue.restore(businessDate) })

    if (result.kind === "unavailable") {
      return new CompanyUnavailableError(
        "Company組織snapshotを読み出せません",
        "organization_snapshot_unavailable",
        { cause: result.cause },
      )
    }

    if (result.kind === "invalid") {
      return new CompanyConflictError(
        "Company組織snapshotが不整合です",
        "code" in result.error ? String(result.error.code) : "organization_snapshot_invalid",
        { cause: result.error },
      )
    }

    return result
  }
}
