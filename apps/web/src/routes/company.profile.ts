/** /company/profile */
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { hasCorrectionEvidence } from "@/api/http/company/has-correction-evidence"
import { CompanyChangeRepository } from "@open-base/core/company/change/infrastructure/repositories/company-change.repository"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { resolveCompanyRecordedAt } from "@/api/http/company/resolve-company-recorded-at"
import { CreateCompanyProfile } from "@open-base/core/company/change/application/create-company-profile"
import { DeleteCompanyProfile } from "@open-base/core/company/change/application/delete-company-profile"
import { UpdateCompanyProfile } from "@open-base/core/company/change/application/update-company-profile"
import {
  CompanyResourceValidationError,
  CompanySnapshotRevisionError,
} from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import {
  CompanyAccessDeniedError,
  CompanyAuthenticationRequiredError,
  CompanyBodyInvalidError,
  CompanyCommandConflictError,
  CompanyDatabaseUnavailableError,
  CompanyEffectiveDateQueryConflictError,
  CompanyHeadersInvalidError,
  CompanyInvariantValidationError,
  CompanyQueryInvalidError,
  CompanyReadUnavailableError,
  CompanyResourceConflictError,
  CompanyResourceOrganizationMismatchError,
  CompanyRevisionConflictError,
  CompanyWriteUnavailableError,
} from "@/api/http/company/errors"
import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/api/http/company/factory"
import { z } from "zod"

const date = z.string().refine((value): boolean => CalendarDateValue.isValid(value))

// @authorization service
export const GET = companyFactory.createHandlers(
  zValidator(
    "header",
    z.object({
      "x-company-organization-id": z.string().regex(/^\S{1,255}$/),
    }),
    (validation) => {
      if (!validation.success) {
        throw new CompanyHeadersInvalidError(validation.error)
      }
    },
  ),
  zValidator(
    "query",
    z.object({
      id: z
        .union([z.string().regex(/^\S{1,255}$/), z.array(z.string().regex(/^\S{1,255}$/)).max(100)])
        .optional(),
      organization_revision: z
        .string()
        .regex(/^(0|[1-9]\d*)$/)
        .transform(Number)
        .pipe(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER))
        .optional(),
      effective_on: date.optional(),
      as_of: date.optional(),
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

    const database = context.env.DB
    if (database === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }

    const headers = context.req.valid("header")
    const requestQuery = context.req.valid("query")
    if (
      requestQuery.effective_on !== undefined &&
      requestQuery.as_of !== undefined &&
      requestQuery.effective_on !== requestQuery.as_of
    ) {
      throw new CompanyEffectiveDateQueryConflictError()
    }

    const ids =
      requestQuery.id === undefined
        ? []
        : Array.isArray(requestQuery.id)
          ? requestQuery.id
          : [requestQuery.id]
    const explicitDate = requestQuery.effective_on ?? requestQuery.as_of
    const clock = context.var.companyClock
    if (explicitDate === undefined && clock === undefined) {
      throw new CompanyReadUnavailableError(new Error("Company clock is unavailable"))
    }
    const effectiveOn =
      explicitDate ??
      context.var.companyBusinessDate.resolve({
        now: clock?.().toISOString() ?? "",
        timeZone: context.env.COMPANY_TIME_ZONE,
      })
    if (effectiveOn instanceof Error) {
      throw new CompanyReadUnavailableError(effectiveOn)
    }
    const query = {
      organizationId: headers["x-company-organization-id"],
      organizationRevision: requestQuery.organization_revision,
      types: ["legal-entity", "company-profile"] as const,
      ...(ids.length === 0 ? {} : { ids }),
      ...(effectiveOn === undefined ? {} : { effectiveOn: CalendarDateValue.restore(effectiveOn) }),
    }
    if (
      !ResourceRevisionValue.isIdentifier(query.organizationId) ||
      query.types.length < 1 ||
      query.types.length > 100 ||
      new Set(query.types).size !== query.types.length ||
      (query.ids !== undefined &&
        (query.ids.length < 1 ||
          query.ids.length > 100 ||
          new Set(query.ids).size !== query.ids.length ||
          !query.ids.every((id) => ResourceRevisionValue.isIdentifier(id)))) ||
      (query.effectiveOn !== undefined && !CalendarDateValue.isValid(query.effectiveOn))
    ) {
      throw new CompanyQueryInvalidError(new CompanyResourceValidationError("invalid_query"))
    }
    if (
      (!actor.organizationIds.includes(query.organizationId) &&
        !actor.organizationIds.includes("*")) ||
      !actor.hasCapability("company:read")
    ) {
      throw new CompanyAccessDeniedError()
    }

    const openCompanyResources = new ReadCompanyResources({
      env: { ...context.env, DB: database },
      var: context.var,
    })
    const result = await openCompanyResources.findMany(query)
    if (!result.ok) {
      if (result.cause instanceof CompanySnapshotRevisionError) {
        throw new CompanyQueryInvalidError(result.cause)
      }
      throw new CompanyReadUnavailableError(result.cause)
    }

    context.header("etag", `"${result.organizationRevision}"`)

    return context.json(
      {
        organizationId: query.organizationId,
        organizationRevision: result.organizationRevision,
        resources: result.resources,
      },
      200,
    )
  },
)

// @authorization service
export const POST = companyFactory.createHandlers(
  zValidator(
    "header",
    z.object({
      "x-company-organization-id": z.string().regex(/^\S{1,255}$/),
      "idempotency-key": z.string().regex(/^\S{1,255}$/),
      "if-match": z.string().regex(/^(?:W\/)?(?:"\d+"|\d+)$/),
    }),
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
        reason: z.string().trim().min(1).max(2_000),
        evidenceReferences: z
          .array(
            z.strictObject({
              context: z.string().trim().min(1).max(100),
              kind: z.string().trim().min(1).max(100),
              id: z.string().trim().min(1).max(512),
              version: z.string().trim().min(1).max(255),
            }),
          )
          .max(100)
          .optional(),
        corrections: z
          .array(
            z.strictObject({
              type: z.enum(["legal-entity", "company-profile"]),
              id: z.string().regex(/^\S{1,255}$/),
              revision: z.number().int().min(2),
              correctsRevision: z.number().int().min(1),
            }),
          )
          .max(100)
          .optional(),
        resources: z
          .array(
            z.discriminatedUnion("type", [
              z.object({
                organizationId: z.string().regex(/^\S{1,255}$/),
                type: z.literal("legal-entity"),
                id: z.string().regex(/^\S{1,255}$/),
                revision: z.number().int().min(1),
                state: z.enum(["active", "void"]),
                effectiveFrom: date,
                effectiveTo: date.nullable(),
                attributes: z
                  .object({
                    officialName: z.string().trim().min(1).max(2_000),
                    jurisdictionCountryCode: z.string().regex(/^[A-Z]{2}$/),
                    registrationNumber: z.string().trim().min(1).max(255).nullable(),
                    defaultCurrencyCode: z.string().regex(/^[A-Z]{3}$/),
                  })
                  .strict(),
              }),
              z.object({
                organizationId: z.string().regex(/^\S{1,255}$/),
                type: z.literal("company-profile"),
                id: z.string().regex(/^\S{1,255}$/),
                revision: z.number().int().min(1),
                state: z.enum(["active", "void"]),
                effectiveFrom: date,
                effectiveTo: date.nullable(),
                attributes: z
                  .object({
                    displayName: z.string().trim().min(1).max(2_000),
                    representativeName: z.string().trim().min(1).max(2_000).optional(),
                    locale: z.string().regex(/^[a-z]{2,3}(?:-[A-Z]{2})?$/),
                    timeZone: z.string().regex(/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+)$/),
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
                      .optional(),
                    phone: z.string().trim().min(1).max(50).optional(),
                  })
                  .strict(),
              }),
            ]),
          )
          .min(1)
          .max(100),
      })
      .refine(hasCorrectionEvidence, { path: ["evidenceReferences"] }),
    (validation) => {
      if (!validation.success) {
        throw new CompanyBodyInvalidError(validation.error)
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

    const headers = context.req.valid("header")
    const body = context.req.valid("json")
    const organizationId = headers["x-company-organization-id"]
    if (body.resources.some((resource) => resource.organizationId !== organizationId)) {
      throw new CompanyResourceOrganizationMismatchError()
    }

    const change = {
      commandId: headers["idempotency-key"],
      expectedRevision: Number(headers["if-match"].replace(/^W\//, "").replace(/^"|"$/g, "")),
      reason: body.reason,
      evidenceReferences: body.evidenceReferences,
      corrections: body.corrections,
      recordedAt: resolveCompanyRecordedAt(context.var.companyClock),
      resources: body.resources.map((resource) => ({
        ...resource,
        effectiveFrom: CalendarDateValue.restore(resource.effectiveFrom),
        effectiveTo:
          resource.effectiveTo === null ? null : CalendarDateValue.restore(resource.effectiveTo),
        attributes: resource.attributes,
      })),
    }
    const companyChangeRepository = new CompanyChangeRepository(c)
    const applicationContext = {
      companyChangeRepository,
    }
    let operation: CreateCompanyProfile | UpdateCompanyProfile | DeleteCompanyProfile | null = null
    if (
      body.resources.every((resource) => resource.revision === 1 && resource.state === "active")
    ) {
      operation = new CreateCompanyProfile(c, applicationContext)
    } else if (
      body.resources.every((resource) => resource.revision > 1 && resource.state === "active")
    ) {
      operation = new UpdateCompanyProfile(c, applicationContext)
    } else if (
      body.resources.every((resource) => resource.revision > 1 && resource.state === "void")
    ) {
      operation = new DeleteCompanyProfile(c, applicationContext)
    } else {
      throw new CompanyInvariantValidationError("invalid_change")
    }

    const result = await operation.execute({ ...change, actor })

    if (result.kind === "forbidden") {
      throw new CompanyAccessDeniedError()
    }
    if (result.kind === "invalid") {
      throw new CompanyInvariantValidationError(result.error.code, result.error)
    }
    if (result.kind === "conflict") {
      throw new CompanyRevisionConflictError(`"${result.actualRevision}"`)
    }
    if (result.kind === "resource_conflict") {
      throw new CompanyResourceConflictError()
    }
    if (result.kind === "command_conflict") {
      throw new CompanyCommandConflictError()
    }
    if (result.kind === "unavailable") {
      throw new CompanyWriteUnavailableError(result.cause)
    }

    context.header("etag", `"${result.organizationRevision}"`)

    return context.json(
      {
        organizationId,
        organizationRevision: result.organizationRevision,
        replayed: result.replayed,
      },
      result.replayed ? 200 : 201,
    )
  },
)
