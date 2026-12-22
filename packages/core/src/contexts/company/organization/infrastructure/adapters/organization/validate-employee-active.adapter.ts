import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadWorkforceState } from "@open-base/core/company/organization/lib/workforce/read-workforce-state"
import { EmployeeLifecycleWorkforceAdapter } from "@open-base/core/company/organization/infrastructure/adapters/workforce/employee-lifecycle-workforce.adapter"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export type EmployeeActiveResult =
  | { valid: true }
  | {
      valid: false
      code: "not_found" | "archived" | "not_active" | "retired" | "department_archived"
      message: string
    }

export class ValidateEmployeeActiveAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** canonical Workforce snapshotだけから指定時点の在籍有効性を検証する。 */
  async validateEmployeeActive(
    employeeId: EmployeeId,
    businessDate: string,
  ): Promise<EmployeeActiveResult | Error> {
    const state = await new ReadWorkforceState({
      workforce: new EmployeeLifecycleWorkforceAdapter(this.c),
      organization: new ReadOrganizationUnits(this.c),
    }).execute({
      employeeId,
      asOf: CalendarDateValue.restore(businessDate),
    })
    if (state.kind === "not_found") {
      return { valid: false, code: "not_found", message: "employee not found" }
    }
    if (state.kind !== "found") {
      return new CompanyUnavailableError(
        "Company workforceを検証できません",
        "company_workforce_unavailable",
        state.kind === "unavailable" ? { cause: state.cause } : { cause: state.error },
      )
    }
    if (state.state.status !== "ACTIVE" && state.state.status !== "ON_LEAVE") {
      return { valid: false, code: "not_active", message: "employee is not active" }
    }

    return { valid: true }
  }
}
