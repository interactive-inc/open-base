import { ReadDirectReports } from "@open-base/core/company/organization/interface/queries/read-direct-reports"
import {
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import { companyFactory } from "@/api/http/company/factory"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

// @authorization owner - 本人が現在管理する直属のCompany従業員だけを返す
export const GET = companyFactory.createHandlers(async (context) => {
  const actor = context.var.companyActor
  if (actor === undefined) {
    throw new CompanyAuthenticationRequiredError()
  }
  if (
    !actor.hasCapability("company:read") ||
    !actor.canAccessOrganization(CompanyOrganizationIdValue.DEFAULT)
  ) {
    throw new CompanyReadForbiddenError()
  }
  if (actor.employeeId === null) {
    return context.json({ data: [] }, 200)
  }
  if (context.env.DB === undefined) {
    throw new CompanyDatabaseUnavailableError()
  }

  const reports = await new ReadDirectReports({
    env: { ...context.env, DB: context.env.DB },
    var: context.var,
  }).execute({ managerEmployeeId: actor.employeeId })
  if (reports instanceof Error) {
    throw new CompanyReadUnavailableError(reports)
  }

  return context.json(
    {
      data: reports.map((report) => ({
        employee_id: report.id,
        code: report.code,
        name: report.name,
        dept_name: report.organizationUnitName,
        position: report.position,
      })),
    },
    200,
  )
})
