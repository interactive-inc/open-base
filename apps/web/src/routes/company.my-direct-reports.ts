import { ReadCanonicalOrganizationStateAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/read-canonical-organization-state.adapter"
import { ReadCompanySnapshotEmployeesAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/read-company-snapshot-employees.adapter"
import {
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/lib/company/errors"
import { companyFactory } from "@/lib/company/request-environment/factory"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

// @authorization owner - 本人が現在管理する直属のCompany従業員だけを返す
export const GET = companyFactory.createHandlers(async (context) => {
  const actor = context.var.companyActor
  if (actor === undefined) {
    throw new CompanyAuthenticationRequiredError()
  }
  if (
    !actor.hasCapability("company:read") ||
    !actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID)
  ) {
    throw new CompanyReadForbiddenError()
  }
  if (actor.employeeId === null) {
    return context.json({ data: [] }, 200)
  }
  if (context.env.DB === undefined) {
    throw new CompanyDatabaseUnavailableError()
  }

  const companyContext = {
    env: {
      DB: context.env.DB,
      COMPANY_TIME_ZONE: context.env.COMPANY_TIME_ZONE,
      ...(context.var.companyClock === undefined
        ? {}
        : { NOW: context.var.companyClock().toISOString() }),
    },
    var: context.var,
  }
  const readCanonicalOrganizationStateAdapter = new ReadCanonicalOrganizationStateAdapter(
    companyContext,
  )
  const organization = await readCanonicalOrganizationStateAdapter.readCanonicalOrganizationState()
  if (organization instanceof Error) {
    throw new CompanyReadUnavailableError(organization)
  }

  const reportIds = new Set(
    organization.managementRelations
      .filter((relation) => relation.managerEmployeeId === actor.employeeId)
      .map((relation) => relation.employeeId),
  )
  const readCompanySnapshotEmployeesAdapter = new ReadCompanySnapshotEmployeesAdapter(
    companyContext,
  )
  const employees = await readCompanySnapshotEmployeesAdapter.read({
    employeeIds: organization.employees
      .filter((employee) => employee.status === "ACTIVE" && reportIds.has(employee.employeeId))
      .map((employee) => employee.employeeId),
    asOf: organization.organization.asOf,
    organizationRevision: organization.organization.revision,
    companyRevision: organization.companyRevision,
  })
  if (employees instanceof Error) {
    throw new CompanyReadUnavailableError(employees)
  }
  const data = employees
    .toSorted((left, right) =>
      (left.employeeCode ?? left.id).localeCompare(right.employeeCode ?? right.id),
    )
    .map((employee) => ({
      employee_id: employee.id,
      code: employee.employeeCode,
      name: employee.officialName,
      dept_name: employee.primaryAssignment?.organizationUnitName ?? null,
      position: employee.primaryAssignment?.positionTitle ?? null,
    }))

  return context.json({ data }, 200)
})
