import { CompanyPersonnelEventRepository } from "@open-base/core/company/personnel/infrastructure/repositories/employee-lifecycle/company-personnel-event.repository"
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

// @authorization permission - 既定organizationのemployee:attributes:readまたはemployee:writeで追記順の人事発令を読む
export const GET = companyFactory.createHandlers(
  zValidator(
    "query",
    z
      .object({
        after_sequence: z.coerce
          .number()
          .int()
          .nonnegative()
          .max(Number.MAX_SAFE_INTEGER)
          .default(0),
        limit: z.coerce.number().int().min(1).max(100).default(25),
        recorded_since: z.iso
          .datetime({ offset: true })
          .refine((value) => Date.parse(value) >= 0)
          .default("1970-01-01T00:00:00.000Z"),
      })
      .strict(),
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
    const query = context.req.valid("query")
    const companyPersonnelEventRepository = new CompanyPersonnelEventRepository({
      env: { ...context.env, DB: context.env.DB },
      var: context.var,
    })
    const events = await companyPersonnelEventRepository.list({
      after: query.after_sequence,
      limit: query.limit,
      recordedSince: Math.ceil(Date.parse(query.recorded_since) / 1000),
    })
    if (events instanceof Error) {
      throw new CompanyReadUnavailableError(events)
    }
    return context.json(
      {
        data: events.map((event) => {
          const effect = event.employmentEffect()
          return {
            sequence: event.sequence,
            id: event.id,
            employee_id: event.employeeId,
            kind: event.kind,
            event_on: event.eventOn,
            recorded_at: new Date(event.recordedAt * 1000).toISOString(),
            fingerprint: event.fingerprint,
            corrects_action_id: event.correctsActionId,
            corrected_by_action_id: event.correctedByActionId,
            summary: event.summary,
            employment_effect: effect instanceof Error ? null : effect,
            employment_effect_unresolved: effect instanceof Error,
          }
        }),
        next_sequence: events.at(-1)?.sequence ?? query.after_sequence,
      },
      200,
    )
  },
)
