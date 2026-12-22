import { CompanyEmployeeDirectoryReadAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/employee-directory-read.adapter"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import { CompanyPersonnelHistoryRepository } from "@open-base/core/company/personnel/infrastructure/repositories/employee-lifecycle/company-personnel-history.repository"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import {
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyQueryInvalidError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/lib/company/errors"
import { companyFactory } from "@/lib/company/request-environment/factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

// @authorization permission - 既定organizationのemployee:attributes:readまたはemployee:writeで確定した人事発令を読む
export const GET = companyFactory.createHandlers(
  zValidator(
    "query",
    z
      .object({
        employee_id: z
          .string()
          .regex(/^\S{1,255}$/)
          .optional(),
        id: z
          .string()
          .regex(/^\S{1,255}$/)
          .optional(),
        from: z.string().date().optional(),
        to: z.string().date().optional(),
        limit: z.coerce.number().int().min(1).max(100).default(25),
        cursor: z.string().min(1).max(2048).optional(),
      })
      .strict()
      .refine(
        (query) => query.from === undefined || query.to === undefined || query.from <= query.to,
      ),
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
      !actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID) ||
      !(actor.hasPermission("employee:attributes:read") || actor.hasPermission("employee:write"))
    ) {
      throw new CompanyReadForbiddenError()
    }
    if (context.env.DB === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }
    const c = { env: { ...context.env, DB: context.env.DB }, var: context.var }
    const query = context.req.valid("query")
    const companyPersonnelHistoryRepository = new CompanyPersonnelHistoryRepository({
      env: { ...context.env, DB: context.env.DB },
      var: context.var,
    })
    const result = await companyPersonnelHistoryRepository.list({
      employeeId: query.employee_id ?? null,
      id: query.id ?? null,
      from: query.from ?? null,
      to: query.to ?? null,
      limit: query.limit,
      cursor: query.cursor ?? null,
    })
    if (result instanceof CompanyValidationError) {
      throw new CompanyQueryInvalidError(result)
    }
    if (result instanceof Error) {
      throw new CompanyReadUnavailableError(result)
    }
    const companyEmployeeDirectoryReadAdapter = new CompanyEmployeeDirectoryReadAdapter({
      ...c,
      env: {
        DB: context.env.DB,
        NOW: context.env.NOW,
        COMPANY_TIME_ZONE: context.env.COMPANY_TIME_ZONE,
      },
    })
    const employees = await companyEmployeeDirectoryReadAdapter.findForEmployeeIds(
      result.data.map((event) => restoreOpaqueWorkforceId("employee", event.employeeId)),
    )
    if (employees instanceof Error) {
      throw new CompanyReadUnavailableError(employees)
    }
    const employeeById = new Map(employees.map((employee) => [String(employee.id), employee]))
    context.header("Cache-Control", "private, no-store")
    return context.json(
      {
        data: result.data.map((event) => ({
          id: event.id,
          employee_id: event.employeeId,
          kind: event.kind,
          current_employee: employeeById.has(event.employeeId)
            ? {
                code: employeeById.get(event.employeeId)?.employeeCode ?? null,
                name: employeeById.get(event.employeeId)?.officialName ?? null,
              }
            : null,
          event_on: event.eventOn,
          recorded_at: new Date(event.recordedAt * 1000).toISOString(),
          recorded_by_account_id: event.recorded_by_account_id,
          requested_by_employee_id: event.requested_by_employee_id,
          source_type: event.source_type,
          source_application_id: event.source_application_id,
          corrects_action_id: event.correctsActionId,
          corrected_by_action_id: event.correctedByActionId,
          summary: event.summary,
        })),
        next_cursor: result.nextCursor,
      },
      200,
    )
  },
)
