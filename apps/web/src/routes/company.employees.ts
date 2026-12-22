/** /company/employees */
import { EmployeeChangeRepository } from "@open-base/core/company/workforce/infrastructure/repositories/employee-change.repository"
import { OpenCompanyRevisions } from "@open-base/core/company/organization/interface/operations/open-company-revisions"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { isCanonicalEmployeeText } from "@open-base/core/company/kernel/lib/employee-text"
import { canReadCompanyResource } from "@/lib/company/operations/company-resource-read-permission"
import { resolveCompanyRecordedAt } from "@/lib/company/request-environment/resolve-company-recorded-at"
import { CreateEmployees } from "@open-base/core/company/workforce/application/employees/create-employees"
import { DeleteEmployees } from "@open-base/core/company/workforce/application/employees/delete-employees"
import { UpdateEmployees } from "@open-base/core/company/workforce/application/employees/update-employees"
import {
  CompanyResourceValidationError,
  CompanySnapshotRevisionError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyJsonObject } from "@open-base/core/company/revision/domain/values/resource-revision.value"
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
} from "@/lib/company/errors"
import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/lib/company/request-environment/factory"
import { z } from "zod"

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
      effective_on: z.string().date().optional(),
      as_of: z.string().date().optional(),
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
    const effectiveOn = requestQuery.effective_on ?? requestQuery.as_of
    const query = {
      organizationId: headers["x-company-organization-id"],
      organizationRevision: requestQuery.organization_revision,
      types: ["employee"] as const,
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
      !canReadCompanyResource(actor, "employee")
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
    z.object({
      reason: z.string().trim().min(1).max(2_000),
      resources: z
        .array(
          z.object({
            organizationId: z.string().regex(/^\S{1,255}$/),
            type: z.literal("employee"),
            id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/),
            revision: z.number().int().min(1),
            state: z.enum(["active", "void"]),
            effectiveFrom: z.string().date(),
            effectiveTo: z.string().date().nullable(),
            attributes: z
              .object({
                personId: z.string().regex(/^\S{1,255}$/),
                employeeCode: z
                  .string()
                  .trim()
                  .min(1)
                  .max(64)
                  .refine((value) => isCanonicalEmployeeText(value, 64))
                  .nullable()
                  .optional(),
              })
              .strict(),
          }),
        )
        .min(1)
        .max(100),
    }),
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
    const c = { env: { ...context.env, DB: database }, var: context.var }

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
      recordedAt: resolveCompanyRecordedAt(context.var.companyClock),
      resources: body.resources.map((resource) => ({
        ...resource,
        effectiveFrom: CalendarDateValue.restore(resource.effectiveFrom),
        effectiveTo:
          resource.effectiveTo === null ? null : CalendarDateValue.restore(resource.effectiveTo),
        attributes: resource.attributes as CompanyJsonObject,
      })),
    }
    const employeeChangeRepository = new EmployeeChangeRepository(c)
    const companyRevisionRepository = new OpenCompanyRevisions(c, {
      writeGuard: context.var.companyResourceWriteGuard,
    })
    const applicationContext = {
      employeeChangeRepository,
      companyRevisionRepository,
    }
    let operation: CreateEmployees | UpdateEmployees | DeleteEmployees | null = null
    if (
      body.resources.every((resource) => resource.revision === 1 && resource.state === "active")
    ) {
      operation = new CreateEmployees(c, applicationContext)
    } else if (
      body.resources.every((resource) => resource.revision > 1 && resource.state === "active")
    ) {
      operation = new UpdateEmployees(c, applicationContext)
    } else if (
      body.resources.every((resource) => resource.revision > 1 && resource.state === "void")
    ) {
      operation = new DeleteEmployees(c, applicationContext)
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
