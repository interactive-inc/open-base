import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { UpdateOrganizationProfile } from "@open-base/core/company/organization/application/update-organization-profile"
import { D1OrganizationProfileAdapter } from "@open-base/core/company/organization/infrastructure/adapters/d1-organization-profile.adapter"
import { OrganizationProfileChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization-profile-change.repository"
import { organizationProfileVersionSchema } from "@/api/http/company/organization-profile-version.schema"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { toHttpException } from "@/api/http/company/to-http-exception"
import {
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyOrganizationAmbiguousError,
  CompanyOrganizationProfileInvalidError,
  CompanyOrganizationProfileNotConfiguredError,
  CompanyOrganizationProfileReadFailedError,
  CompanyReadForbiddenError,
  CompanyHeadersInvalidError,
  CompanyOrganizationProfileWriteFailedError,
} from "@/api/http/company/errors"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { companyFactory } from "@/api/http/company/factory"

// @authorization permission - Company readと一つのorganization scopeで表示時点の情報を読む
export const GET = companyFactory.createHandlers(async (context) => {
  const actor = context.var.companyActor
  if (actor === undefined) {
    throw new CompanyAuthenticationRequiredError()
  }
  if (!actor.hasCapability("company:read")) {
    throw new CompanyReadForbiddenError()
  }
  if (actor.organizationIds.length !== 1 || actor.organizationIds[0] === "*") {
    throw new CompanyOrganizationAmbiguousError()
  }
  const database = context.env.DB
  if (database === undefined) {
    throw new CompanyDatabaseUnavailableError()
  }
  const clock = context.var.companyClock
  if (clock === undefined) {
    throw new CompanyOrganizationProfileReadFailedError(new Error("Company clock is unavailable"))
  }
  const effectiveOn = context.var.companyBusinessDate.resolve({
    now: clock().toISOString(),
    timeZone: context.env.COMPANY_TIME_ZONE,
  })
  if (effectiveOn instanceof Error) {
    throw new CompanyOrganizationProfileReadFailedError(effectiveOn)
  }
  const d1OrganizationProfileAdapter = new D1OrganizationProfileAdapter({
    env: { ...context.env, DB: database },
    var: context.var,
  })
  const result = await d1OrganizationProfileAdapter.find(actor.organizationIds[0], effectiveOn)
  if (result instanceof Error) {
    throw new CompanyOrganizationProfileReadFailedError(result)
  }
  if (result === null) {
    throw new CompanyOrganizationProfileNotConfiguredError()
  }
  context.header("etag", `"${result.version.organizationRevision}"`)
  return context.json({
    name: result.name,
    representativeName: result.representativeName,
    locale: result.locale,
    timeZone: result.timeZone,
    fiscalYearStartMonth: result.fiscalYearStartMonth,
    address: result.address,
    phone: result.phone,
    version: result.version,
  })
})

// @authorization service - 表示した会社版と営業日を管理資格とともにapplicationへ渡す
export const PUT = companyFactory.createHandlers(
  zValidator(
    "header",
    z.object({ "idempotency-key": z.string().regex(/^\S{1,255}$/) }),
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
        name: z.string().trim().min(1).max(2000),
        representativeName: z.string().trim().min(1).max(2000),
        locale: z.string(),
        timeZone: z.string(),
        fiscalYearStartMonth: z.number().int().min(1).max(12),
        address: z
          .strictObject({
            country: z
              .string()
              .regex(/^[A-Z]{2}$/)
              .nullable(),
            postalCode: z.string().trim().min(1).max(20).nullable(),
            region: z.string().trim().min(1).nullable(),
            city: z.string().trim().min(1).nullable(),
            lines: z.array(z.string().trim().min(1)),
          })
          .nullable()
          .optional(),
        phone: z.string().trim().min(1).max(50).nullable().optional(),
        version: organizationProfileVersionSchema,
        reason: z.string().trim().min(1).max(2000),
      })
      .strict(),
    (validation) => {
      if (!validation.success) {
        throw new CompanyOrganizationProfileInvalidError(validation.error)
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
    const c = withRevisionAccess(
      { env: { ...context.env, DB: database }, var: context.var },
      await context.var.requireCompanyAccess(),
    )
    const clock = context.var.companyClock
    if (clock === undefined) {
      throw new CompanyOrganizationProfileWriteFailedError(
        new Error("Company clock is unavailable"),
      )
    }
    const organizationProfileChangeRepository = new OrganizationProfileChangeRepository(c)
    const updateOrganizationProfile = new UpdateOrganizationProfile(c, {
      organizationProfileChangeRepository,
    })
    const result = await updateOrganizationProfile.execute({
      actor,
      now: clock(),
      businessTimeZone: context.env.COMPANY_TIME_ZONE,
      ...context.req.valid("json"),
      commandId: context.req.valid("header")["idempotency-key"],
    })
    if (result instanceof CompanyOperationError) {
      throw toHttpException(result)
    }
    context.header("etag", `"${result.organizationRevision}"`)
    return context.json(result)
  },
)
