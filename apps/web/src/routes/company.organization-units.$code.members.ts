import { ReadCurrentOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-current-organization-units"
import { ReadOrganizationUnitMembers } from "@open-base/core/company/organization/interface/queries/read-organization-unit-members"
import {
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyOrganizationUnitNotFoundError,
  CompanyQueryInvalidError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/api/http/company/factory"
import { z } from "zod"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

// @authorization permission - company:read capabilityで組織所属者を読む
export const GET = companyFactory.createHandlers(
  zValidator("param", z.object({ code: z.string().trim().min(1).max(64) }), (validation) => {
    if (!validation.success) {
      throw new CompanyQueryInvalidError(validation.error)
    }
  }),
  async (context) => {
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
    const code = context.req.valid("param").code

    const c = { env: { ...context.env, DB: context.env.DB }, var: context.var }
    const results = await Promise.all([
      new ReadCurrentOrganizationUnits(c).execute(),
      new ReadOrganizationUnitMembers(c).execute({ organizationUnitCode: code }),
    ])
    const units = results[0]
    const members = results[1]
    if (units instanceof Error) {
      throw new CompanyReadUnavailableError(units)
    }
    if (members instanceof Error) {
      throw new CompanyReadUnavailableError(members)
    }
    const unit = units.find((candidate) => candidate.code === code)
    if (unit === undefined) {
      throw new CompanyOrganizationUnitNotFoundError()
    }

    return context.json(
      members.map((member) => {
        const managerCodes = member.managers.flatMap((manager) => manager.code ?? []).toSorted()

        return {
          employee_code: member.code,
          employee_name: member.name,
          position: member.position,
          manager_employee_code: member.managers.length === 1 ? (managerCodes[0] ?? null) : null,
          manager_employee_codes: managerCodes,
          manager_employee_ids: member.managers.map((manager) => manager.id).toSorted(),
          is_manager: member.code === unit.managerEmployeeCode,
        }
      }),
      200,
    )
  },
)
