import { ReadReportingLine } from "@open-base/core/company/organization/interface/queries/read-reporting-line"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import {
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyReportingLineNotFoundError,
  CompanyQueryInvalidError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/api/http/company/factory"
import { z } from "zod"

// @authorization permission - employee:read で報告ラインを読む
export const GET = companyFactory.createHandlers(
  zValidator(
    "param",
    z.object({ employeeCode: z.string().trim().min(1).max(255) }),
    (validation) => {
      if (!validation.success) {
        throw new CompanyQueryInvalidError(validation.error)
      }
    },
  ),
  async (context) => {
    const actor = context.var.companyActor
    if (actor === undefined) {
      throw new CompanyAuthenticationRequiredError()
    }
    if (
      !actor.canReadResource("employee") ||
      !actor.canAccessOrganization(CompanyOrganizationIdValue.DEFAULT)
    ) {
      throw new CompanyReadForbiddenError()
    }
    if (context.env.DB === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }

    const line = await new ReadReportingLine({
      env: { ...context.env, DB: context.env.DB },
      var: context.var,
    }).execute({ employee: context.req.valid("param").employeeCode })
    if (line instanceof Error) {
      throw new CompanyReadUnavailableError(line)
    }
    if (line === null) {
      throw new CompanyReportingLineNotFoundError()
    }

    return context.json(
      line.map((node) => ({
        employee_id: node.id,
        employee_code: node.code,
        employee_name: node.name,
        department_code: node.organizationUnitCode,
        position: node.position,
        depth: node.depth,
        manager_employee_ids: node.managerEmployeeIds,
      })),
      200,
    )
  },
)
