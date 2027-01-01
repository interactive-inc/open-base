import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"
import { ReadCompanyDay } from "@open-base/core/company/revision/interface/queries/read-company-day"

type LiveEmployeeAccess = {
  status: "ACTIVE" | "ON_LEAVE"
  source: "employment"
  businessDate: CalendarDate
  projected: boolean
}

/** 会社営業日の名簿の在籍と休職から、アクセス資格を解決する。 */
export class ResolveLiveEmployeeAccess {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async resolveLiveEmployeeAccess(
    employeeId: EmployeeId,
  ): Promise<LiveEmployeeAccess | null | CompanyUnavailableError> {
    const result = await this.resolveMany([employeeId])

    return result instanceof Error ? result : (result.get(employeeId) ?? null)
  }

  async resolveMany(
    employeeIds: ReadonlyArray<EmployeeId>,
    asOf?: CalendarDate,
  ): Promise<ReadonlyMap<EmployeeId, LiveEmployeeAccess | null> | CompanyUnavailableError> {
    const employees = await new ReadCompanyDay(this.c).execute<{
      id: EmployeeId
      status: LiveEmployeeAccess["status"]
      business_date: CalendarDate
      is_projected: number
    }>({
      employees: sql`SELECT value AS id FROM json_each(${JSON.stringify(employeeIds)})`,
      selection: sql`SELECT employee.id, asked.date AS business_date, asked.is_projected,
        CASE employee.status WHEN 'active' THEN 'ACTIVE' ELSE 'ON_LEAVE' END AS status
        FROM asked CROSS JOIN day_employees AS employee WHERE employee.status IN ('active', 'leave')`,
      asOf,
    })

    if (employees instanceof Error) {
      return employees
    }

    const accesses = new Map<EmployeeId, LiveEmployeeAccess | null>(
      employeeIds.map((id) => [id, null]),
    )

    for (const employee of employees) {
      accesses.set(employee.id, {
        status: employee.status,
        source: "employment",
        businessDate: employee.business_date,
        projected: employee.is_projected === 1,
      })
    }

    return accesses
  }
}
