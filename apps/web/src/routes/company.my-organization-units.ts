import { ReadEmployeeOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-employee-organization-units"
import {
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import { companyFactory } from "@/api/http/company/factory"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

// @authorization owner - 本人が現在所属するCompany組織単位だけを返す
export const GET = companyFactory.createHandlers(async (context) => {
  const actor = context.var.companyActor
  if (actor === undefined) {
    throw new CompanyAuthenticationRequiredError()
  }
  if (
    !actor.canAccessOrganization(CompanyOrganizationIdValue.DEFAULT) ||
    !actor.hasCapability("company:read")
  ) {
    throw new CompanyReadForbiddenError()
  }
  if (actor.employeeId === null) {
    return context.json({ data: [] }, 200)
  }
  if (context.env.DB === undefined) {
    throw new CompanyDatabaseUnavailableError()
  }

  const units = await new ReadEmployeeOrganizationUnits({
    env: { ...context.env, DB: context.env.DB },
    var: context.var,
  }).execute({ employeeId: actor.employeeId })
  if (units instanceof Error) {
    throw new CompanyReadUnavailableError(units)
  }

  return context.json(
    {
      data: units.map((unit) => ({
        code: unit.code,
        name: unit.name,
        assignment_type: unit.assignmentType,
      })),
    },
    200,
  )
})
