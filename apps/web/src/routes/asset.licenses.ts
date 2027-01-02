import { ReadLicenses } from "@open-base/core/asset/license/interface/queries/read-licenses"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { IsContractActive } from "@open-base/core/commerce/contract/interface/queries/is-contract-active"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { licenseInputSchema } from "@/api/http/asset/license-input"
import { RecordLicense } from "@open-base/core/asset/license/application/record-license"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { LicenseRepository } from "@open-base/core/asset/license/infrastructure/repositories/license.repository"
import { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"

// @authorization permission - 在籍とソフトウェアの契約の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema
      .safeExtend({ renews_by: z.iso.date().optional(), review_on: z.iso.date().optional() })
      .refine(
        (query) =>
          !query.history || (query.renews_by === undefined && query.review_on === undefined),
      ),
  ),
  async (c) => {
    const actor = await c.var.requireEmployedActor("license:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    if (query.review_on !== undefined && !CalendarDateValue.isValid(query.review_on)) {
      throw new HTTPException(400, { message: "invalid_review_on" })
    }
    const data = await new ReadLicenses(context).execute({
      query,
      reviewOn: query.review_on,
      activeOn: (ids, on) => c.var.employees.activeOn(ids, CalendarDateValue.restore(on)),
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍とソフトウェアの契約の変更権限を検査し、担当者の在籍と、参照する契約の版を契約の参照権限で確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", licenseInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("license:write", "license:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    if (command.contract !== null && command.action !== "end") {
      requireReadableFeature(c, actor, {
        key: "contract",
        message: "contract_reference_forbidden",
      })
    }

    const context = withRevisionAccess(c, actor)
    const isContractActive =
      command.contract !== null &&
      command.action !== "end" &&
      (await new IsContractActive(context).execute({
        contract: command.contract,
        counterpartyId: command.contract.counterparty_id,
        date: today,
      }))
    const licenseRepository = new LicenseRepository(context)
    const licenseAssignmentRepository = new LicenseAssignmentRepository(context)
    const recordLicense = new RecordLicense(context, {
      licenseRepository,
      licenseAssignmentRepository,
    })
    const result = await recordLicense.execute({
      ...command,
      key: key.data,
      today,
      isOwnerActive: await c.var.employees.allActiveOn([command.owner_id], today),
      isContractActive,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
