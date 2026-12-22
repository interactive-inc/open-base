import { canReadCompanyResource } from "@/lib/company/operations/company-resource-read-permission"
import { CompanyEmployeeDirectoryReadAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/employee-directory-read.adapter"
import {
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyQueryInvalidError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/lib/company/errors"
import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/lib/company/request-environment/factory"
import { z } from "zod"

// @authorization permission - employee:read または company:admin で従業員名簿を読む
export const GET = companyFactory.createHandlers(
  zValidator(
    "query",
    z.object({
      q: z.string().trim().min(1).max(200).optional(),
      organization_unit: z.string().trim().min(1).max(200).optional(),
      status: z.enum(["active", "leave", "retired"]).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
      offset: z.coerce.number().int().min(0).max(10_000).default(0),
    }),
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
    if (!canReadCompanyResource(actor, "employee")) {
      throw new CompanyReadForbiddenError()
    }
    if (context.env.DB === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }
    const c = { env: { ...context.env, DB: context.env.DB }, var: context.var }

    const query = context.req.valid("query")
    const companyEmployeeDirectoryReadAdapter = new CompanyEmployeeDirectoryReadAdapter({
      ...c,
      env: {
        DB: context.env.DB,
        COMPANY_TIME_ZONE: context.env.COMPANY_TIME_ZONE,
        ...(context.var.companyClock === undefined
          ? {}
          : { NOW: context.var.companyClock().toISOString() }),
      },
    })
    const page = await companyEmployeeDirectoryReadAdapter.list({
      query: query.q ?? null,
      organizationUnit: query.organization_unit ?? null,
      status: query.status ?? null,
      limit: query.limit,
      offset: query.offset,
    })
    if (page instanceof Error) {
      throw new CompanyReadUnavailableError(page)
    }

    return context.json(
      {
        data: page.employees.map((employee) => ({
          id: employee.id,
          code: employee.employeeCode,
          name: employee.officialName,
          email: employee.email ?? "",
          status:
            employee.employment?.status === "ACTIVE"
              ? "active"
              : employee.employment?.status === "ON_LEAVE"
                ? "leave"
                : employee.employment?.status === "TERMINATED"
                  ? "retired"
                  : "inactive",
          organization_unit_id: employee.primaryAssignment?.organizationUnitId ?? null,
          organization_unit_code: employee.primaryAssignment?.organizationUnitCode ?? null,
          organization_unit_name: employee.primaryAssignment?.organizationUnitName ?? null,
          position: employee.primaryAssignment?.positionTitle ?? null,
        })),
        total: page.total,
      },
      200,
    )
  },
)
