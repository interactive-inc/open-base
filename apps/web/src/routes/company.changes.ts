import { CompanyChangeFeedRepository } from "@open-base/core/company/revision/infrastructure/repositories/core/company-change-feed.repository"
import { CompanySnapshotRevisionError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyChangeCursorValue } from "@open-base/core/company/revision/domain/values/company-change-cursor.value"
import { companyResourceTypes } from "@open-base/core/company/revision/lib/company-resource-type"
import { canReadCompanyResource } from "@/lib/company/operations/company-resource-read-permission"
import { redactCompanyResourceReasons } from "@/lib/company/readers/redact-company-resource-reasons"
import {
  CompanyAuthenticationRequiredError,
  CompanyAccessDeniedError,
  CompanyDatabaseUnavailableError,
  CompanyHeadersInvalidError,
  CompanyQueryInvalidError,
  CompanyReadUnavailableError,
} from "@/lib/company/errors"
import { companyFactory } from "@/lib/company/request-environment/factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization service - 資源ごとの閲覧資格で変更理由・証跡を絞って取得する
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
    "query",
    z.strictObject({
      cursor: z.string().max(4096).optional(),
      through_revision: z.coerce
        .number()
        .int()
        .nonnegative()
        .max(Number.MAX_SAFE_INTEGER)
        .optional(),
      limit: z.coerce.number().int().min(1).max(100).default(25),
      resource_type: z.enum(companyResourceTypes).optional(),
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
    if (!actor.canAccessOrganization(organizationId) || !actor.hasCapability("company:read")) {
      throw new CompanyAccessDeniedError()
    }
    if (context.env.DB === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }
    const query = context.req.valid("query")
    const visibleTypes = companyResourceTypes.filter(
      (type) =>
        (query.resource_type === undefined || type === query.resource_type) &&
        canReadCompanyResource(actor, type),
    )
    if (visibleTypes.length === 0) {
      throw new CompanyAccessDeniedError()
    }
    const cursor = CompanyChangeCursorValue.restore(query.cursor, organizationId)
    if (cursor instanceof Error) {
      throw new CompanyQueryInvalidError(cursor)
    }
    if (cursor.type !== null && !visibleTypes.includes(cursor.type)) {
      throw new CompanyQueryInvalidError(new Error("Cursor resource type is not visible"))
    }
    const companyChangeFeedRepository = new CompanyChangeFeedRepository({
      env: { ...context.env, DB: context.env.DB },
      var: context.var,
    })
    const page = await companyChangeFeedRepository.list({
      organizationId,
      visibleTypes,
      afterRevision: cursor.revision,
      afterType: cursor.type,
      afterId: cursor.id,
      afterResourceRevision: cursor.resourceRevision,
      throughRevision: query.through_revision ?? null,
      limit: query.limit,
    })
    if (page instanceof CompanySnapshotRevisionError) {
      throw new CompanyQueryInvalidError(page)
    }
    if (page instanceof Error) {
      throw new CompanyReadUnavailableError(page)
    }
    const changes = await redactCompanyResourceReasons({
      database: context.env.DB,
      organizationId,
      actor,
      changes: page.changes,
    })
    return context.json({
      data: changes,
      through_revision: page.throughRevision,
      has_more: page.hasMore,
      next_cursor: JSON.stringify(page.next),
    })
  },
)
