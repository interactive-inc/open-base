import { CompanyGovernanceAuthorityError } from "@open-base/core/company/organization/domain/errors"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { ReadCompanyGovernanceAuthority } from "@open-base/core/company/organization/interface/queries/read-company-governance-authority"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import {
  CompanyAccessDeniedError,
  CompanyApplicationConflictError,
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyHeadersInvalidError,
  CompanyQueryInvalidError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/api/http/company/factory"
import { z } from "zod"

const scope = z.discriminatedUnion("scope_type", [
  z
    .object({
      scope_type: z.enum(["organization-unit", "legal-entity", "site", "workplace"]),
      scope_id: z.string().regex(/^\S{1,255}$/),
    })
    .strict(),
  z
    .object({
      scope_type: z.literal("region"),
      region_code: z.string().trim().min(1).max(255),
    })
    .strict(),
  z
    .object({
      scope_type: z.literal("amount"),
      currency_code: z.string().regex(/^[A-Z]{3}$/),
      amount: z.number().finite().nonnegative(),
    })
    .strict(),
])

// @authorization service - technical permissionと分離したCompany上の責務候補をsnapshotで解決する
export const POST = companyFactory.createHandlers(
  zValidator(
    "header",
    z.object({ "x-company-organization-id": z.string().regex(/^\S{1,255}$/) }),
    (validation) => {
      if (!validation.success) {
        throw new CompanyHeadersInvalidError(validation.error)
      }
    },
  ),
  zValidator(
    "json",
    z
      .object({
        as_of: z.string().refine((value): boolean => CalendarDateValue.isValid(value)),
        subject_employee_id: z
          .string()
          .regex(/^\S{1,255}$/)
          .nullable(),
        criteria: z
          .array(
            z
              .object({
                responsibility_code: z.string().trim().min(1).max(255),
                scope: scope.nullable(),
              })
              .strict(),
          )
          .min(1)
          .max(20),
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
    const database = context.env.DB
    if (database === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }
    const c = { env: { ...context.env, DB: database }, var: context.var }
    const organizationId = context.req.valid("header")["x-company-organization-id"]
    if (
      (!actor.organizationIds.includes(organizationId) && !actor.organizationIds.includes("*")) ||
      !actor.hasCapability("company:read")
    ) {
      throw new CompanyAccessDeniedError()
    }
    const body = context.req.valid("json")
    const snapshotGuard = new CompanyAuthoritySnapshotGuard(c)
    const guard = await snapshotGuard.execute({ employeeCodes: [], accountIds: [] })
    if (guard instanceof Error) {
      throw new CompanyReadUnavailableError(guard)
    }
    const resolution = await new ReadCompanyGovernanceAuthority(c).execute({
      organizationId,
      asOf: CalendarDateValue.restore(body.as_of),
      subjectEmployeeId: body.subject_employee_id,
      excludedEmployeeIds: new Set(),
      criteria: body.criteria.map((criterion) => ({
        responsibilityCode: criterion.responsibility_code,
        scope:
          criterion.scope === null
            ? null
            : criterion.scope.scope_type === "region"
              ? {
                  scopeType: "region" as const,
                  regionCode: criterion.scope.region_code,
                }
              : criterion.scope.scope_type === "amount"
                ? {
                    scopeType: "amount" as const,
                    currencyCode: criterion.scope.currency_code,
                    amount: criterion.scope.amount,
                  }
                : {
                    scopeType: criterion.scope.scope_type,
                    scopeId: criterion.scope.scope_id,
                  },
      })),
      resolvedAt: context.var.companyClock?.() ?? new Date(context.env.NOW ?? Date.now()),
    })
    if (resolution instanceof CompanyGovernanceAuthorityError) {
      throw new CompanyApplicationConflictError(resolution.code, resolution.message)
    }
    if (resolution instanceof Error) {
      throw new CompanyReadUnavailableError(resolution)
    }
    // 答えは何度かに分けて読むので、読んでいる間に会社が変わっていれば渡さない。
    const changed = await guard.run().then(
      () => null,
      (cause: unknown) => cause,
    )
    if (isAbortedByGuard(changed)) {
      throw new CompanyApplicationConflictError(
        "company_authority_snapshot_changed",
        "会社の資格情報が変更されました。再度照会してください",
      )
    }
    if (changed !== null) {
      throw new CompanyReadUnavailableError(changed)
    }

    context.header("etag", `"${resolution.snapshot.organizationRevision}"`)
    return context.json(resolution, 200)
  },
)
