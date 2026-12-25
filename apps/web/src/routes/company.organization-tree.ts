import { ReadCurrentOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-current-organization-units"
import {
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import { companyFactory } from "@/api/http/company/factory"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

type TreeNode = {
  code: string
  name: string
  manager_employee_code: string | null
  member_count: number
  children: TreeNode[]
}

// @authorization permission - company:read capabilityで組織ツリーを読む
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
  if (context.env.DB === undefined) {
    throw new CompanyDatabaseUnavailableError()
  }

  const units = await new ReadCurrentOrganizationUnits({
    env: { ...context.env, DB: context.env.DB },
    var: context.var,
  }).execute()
  if (units instanceof Error) {
    throw new CompanyReadUnavailableError(units)
  }

  const nodes = new Map(
    units.map((unit): [string, TreeNode] => [
      unit.code,
      {
        code: unit.code,
        name: unit.name,
        manager_employee_code: unit.managerEmployeeCode,
        member_count: unit.memberCount,
        children: [],
      },
    ]),
  )
  const roots: TreeNode[] = []
  for (const unit of units) {
    const siblings = unit.parentCode === null ? roots : nodes.get(unit.parentCode)?.children
    siblings?.push(nodes.get(unit.code)!)
  }

  return context.json(roots, 200)
})
