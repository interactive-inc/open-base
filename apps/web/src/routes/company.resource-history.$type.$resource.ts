import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/api/http/company/factory"
import { z } from "zod"
import { RedactCompanyChangeReasons } from "@open-base/core/company/workforce/interface/queries/redact-company-change-reasons"
import { CompanySnapshotRevisionError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyResourceHistoryRepository } from "@open-base/core/company/revision/infrastructure/repositories/company-resource-history.repository"
import {
  CompanyAccessDeniedError,
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyHeadersInvalidError,
  CompanyQueryInvalidError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

const revision = z
  .string()
  .regex(/^(0|[1-9]\d*)$/)
  .transform(Number)
  .pipe(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER))

// @authorization service - 人事資源の属性・原資料には従業員閲覧資格も要求する
export const GET = companyFactory.createHandlers(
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
    "param",
    z.object({
      type: z.enum(ResourceRevisionValue.types),
      resource: z.string().regex(/^\S{1,255}$/),
    }),
    (validation) => {
      if (!validation.success) {
        throw new CompanyQueryInvalidError(validation.error)
      }
    },
  ),
  zValidator(
    "query",
    z.strictObject({
      after_revision: revision.default(0),
      through_revision: revision.optional(),
      limit: z.coerce.number().int().min(1).max(100).default(25),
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
    const organizationId = context.req.valid("header")["x-company-organization-id"]
    const { type, resource: id } = context.req.valid("param")
    if (!actor.canAccessOrganization(organizationId) || !actor.canReadResource(type)) {
      throw new CompanyAccessDeniedError()
    }
    if (context.env.DB === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }
    const query = context.req.valid("query")
    const c = { env: { ...context.env, DB: context.env.DB }, var: context.var }
    const companyResourceHistoryRepository = new CompanyResourceHistoryRepository(c)
    const page = await companyResourceHistoryRepository.list({
      organizationId,
      type,
      id,
      afterRevision: query.after_revision,
      throughRevision: query.through_revision ?? null,
      limit: query.limit,
    })
    if (page instanceof CompanySnapshotRevisionError) {
      throw new CompanyQueryInvalidError(page)
    }
    if (page instanceof Error) {
      throw new CompanyReadUnavailableError(page)
    }
    const redactCompanyChangeReasons = new RedactCompanyChangeReasons(c)
    const changes = await redactCompanyChangeReasons.execute({
      organizationId,
      actor,
      changes: page.data.map((row) => row.change),
    })
    context.header("etag", `"${page.throughRevision}"`)
    return context.json({
      organizationId,
      resourceType: type,
      resourceId: id,
      throughRevision: page.throughRevision,
      data: page.data.map((row, index) => ({ ...row, change: changes[index]! })),
      hasMore: page.hasMore,
      nextAfterRevision: page.nextAfterRevision,
    })
  },
)
