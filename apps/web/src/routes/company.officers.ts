/** /company/officers */
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { hasCorrectionEvidence } from "@/api/http/company/has-correction-evidence"
import { CompanyChangeRepository } from "@open-base/core/company/change/infrastructure/repositories/company-change.repository"
import { CreateOfficerTerms } from "@open-base/core/company/change/application/create-officer-terms"
import { UpdateOfficerTerms } from "@open-base/core/company/change/application/update-officer-terms"
import { DeleteOfficerTerms } from "@open-base/core/company/change/application/delete-officer-terms"
import { OfficerTermValue } from "@open-base/core/company/officer/domain/values/officer-term.value"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { resolveCompanyRecordedAt } from "@/api/http/company/resolve-company-recorded-at"
import {
  CompanyResourceValidationError,
  CompanySnapshotRevisionError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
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

const identifier = z.string().regex(/^\S{1,255}$/)

const officerKind = z.enum([
  "director",
  "representative-director",
  "auditor",
  "accounting-advisor",
  "executive-officer",
  "representative-executive-officer",
  "accounting-auditor",
])

/**
 * 役員等の任期を会社版か日付で読む。役員等は登記する事項のため、会社の閲覧資格だけで読める。人物の氏名は
 * `/company/people` で従業員名簿の閲覧資格を持つ人だけが読む。
 */
// @authorization service
export const GET = companyFactory.createHandlers(
  zValidator("header", z.object({ "x-company-organization-id": identifier }), (validation) => {
    if (!validation.success) {
      throw new CompanyHeadersInvalidError(validation.error)
    }
  }),
  zValidator(
    "query",
    z.object({
      id: z.union([identifier, z.array(identifier).max(100)]).optional(),
      kind: officerKind.optional(),
      scheduled_end_by: date.optional(),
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
    const organizationId = context.req.valid("header")["x-company-organization-id"]
    const query = context.req.valid("query")
    if (
      query.effective_on !== undefined &&
      query.as_of !== undefined &&
      query.effective_on !== query.as_of
    ) {
      throw new CompanyEffectiveDateQueryConflictError()
    }
    const ids = query.id === undefined ? [] : Array.isArray(query.id) ? query.id : [query.id]
    if (!ResourceRevisionValue.isIdentifier(organizationId) || new Set(ids).size !== ids.length) {
      throw new CompanyQueryInvalidError(new CompanyResourceValidationError("invalid_query"))
    }
    if (!actor.canAccessOrganization(organizationId) || !actor.canReadResource("officer")) {
      throw new CompanyAccessDeniedError()
    }
    const effectiveOn = query.effective_on ?? query.as_of
    const openCompanyResources = new ReadCompanyResources({
      env: { ...context.env, DB: database },
      var: context.var,
    })
    const result = await openCompanyResources.findMany({
      organizationId,
      organizationRevision: query.organization_revision,
      types: ["officer"],
      ...(ids.length === 0 ? {} : { ids }),
      ...(effectiveOn === undefined ? {} : { effectiveOn: CalendarDateValue.restore(effectiveOn) }),
    })
    if (!result.ok) {
      if (result.cause instanceof CompanySnapshotRevisionError) {
        throw new CompanyQueryInvalidError(result.cause)
      }
      throw new CompanyReadUnavailableError(result.cause)
    }
    context.header("etag", `"${result.organizationRevision}"`)
    return context.json(
      {
        organizationId,
        organizationRevision: result.organizationRevision,
        resources: result.resources.filter(
          (resource) =>
            (query.kind === undefined || resource.attributes.kind === query.kind) &&
            (query.scheduled_end_by === undefined ||
              OfficerTermValue.scheduledEndBy(resource, query.scheduled_end_by)),
        ),
      },
      200,
    )
  },
)

/**
 * 役員等の任期を登録、改訂（退任と訂正を含む）、取消する。`officer:write` を求め、会社版を `if-match`、
 * 冪等キーを `idempotency-key` で受け取る。訂正は訂正する版と証拠を添える。
 */
// @authorization permission
export const POST = companyFactory.createHandlers(
  zValidator(
    "header",
    z.object({
      "x-company-organization-id": identifier,
      "idempotency-key": identifier,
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
              type: z.literal("officer"),
              id: identifier,
              revision: z.number().int().min(2),
              correctsRevision: z.number().int().min(1),
            }),
          )
          .max(100)
          .optional(),
        resources: z
          .array(
            z.object({
              organizationId: identifier,
              type: z.literal("officer"),
              id: identifier,
              revision: z.number().int().min(1),
              state: z.enum(["active", "void"]),
              effectiveFrom: date,
              effectiveTo: date.nullable(),
              attributes: z
                .object({
                  kind: officerKind,
                  holderType: z.enum(["person", "corporation"]),
                  personId: identifier.nullable(),
                  employeeId: identifier.nullable(),
                  corporateName: z.string().trim().min(1).max(300).nullable(),
                  corporateNumber: z
                    .string()
                    .regex(/^\d{13}$/)
                    .nullable(),
                  outside: z.boolean(),
                  appointedOn: date,
                  appointmentResolutionId: identifier.nullable(),
                  scheduledEndOn: date.nullable(),
                  endedOn: date.nullable(),
                  endReason: z
                    .enum(["term-expired", "resigned", "dismissed", "deceased", "other"])
                    .nullable(),
                  endResolutionId: identifier.nullable(),
                  registryCheckedOn: date.optional(),
                })
                .strict(),
            }),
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
    const companyChangeRepository = new CompanyChangeRepository(c)
    const applicationContext = {
      companyChangeRepository,
    }
    let operation: CreateOfficerTerms | UpdateOfficerTerms | DeleteOfficerTerms
    if (
      body.resources.every((resource) => resource.revision === 1 && resource.state === "active")
    ) {
      operation = new CreateOfficerTerms(c, applicationContext)
    } else if (
      body.resources.every((resource) => resource.revision > 1 && resource.state === "active")
    ) {
      operation = new UpdateOfficerTerms(c, applicationContext)
    } else if (
      body.resources.every((resource) => resource.revision > 1 && resource.state === "void")
    ) {
      operation = new DeleteOfficerTerms(c, applicationContext)
    } else {
      throw new CompanyInvariantValidationError("invalid_change")
    }
    const result = await operation.execute({
      actor,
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
    })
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
