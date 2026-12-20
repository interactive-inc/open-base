import { HTTPException } from "hono/http-exception"
import type { CompanyContext } from "@open-base/core/company/workforce/configuration/company-context"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/policies/objective-visibility.policy"

/**
 * 目標を読む人と、その人の今日の主務の組織を Company の名簿で読む。目標の業務と、目標を参照する他の業務が同じ範囲で
 * 閲覧を判定するために使う。兼務の組織は範囲に入れない。
 */
export async function prepareObjectiveViewer(
  c: Readonly<{ env: CompanyContext["env"] }>,
  employeeId: string,
  today: CalendarDate,
): Promise<ObjectiveViewer> {
  const entries = await openCompanyEmployeeDirectory({
    env: c.env,
    asOf: today,
  }).findForEmployeeIds([restoreWorkforceId("employee", employeeId)])
  if (entries instanceof Error)
    throw new HTTPException(503, { message: "employee_directory_unavailable" })
  const entry = entries.find((item) => item.id === employeeId)
  return { employeeId, organizationUnitId: entry?.primaryAssignment?.organizationUnitId ?? null }
}
