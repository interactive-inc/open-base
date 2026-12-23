import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"

/** 従業員がその日に在籍し、アカウントと結び付いているか。名簿を読めなければ503で断る。 */
export async function isEmployeeActiveWithAccount(
  c: Context<HonoEnv>,
  employeeId: string,
  today: string,
) {
  const date = CalendarDateValue.restore(today)
  if (!(await c.var.employees.allActiveOn([employeeId], date))) {
    return false
  }
  const links = await new ReadCompanyAccountEmployeeLinks(c).findMany({
    employeeIds: [employeeId],
    asOf: date,
  })
  if (links instanceof Error) {
    throw new HTTPException(503, { message: "employee_directory_unavailable" })
  }
  return links.some((link) => link.employeeId === employeeId)
}
