import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { taxProfileInputSchema } from "@/api/http/accounting/tax-profile-input"
import { RecordTaxProfile } from "@open-base/core/accounting/tax/application/record-tax-profile"
import { TaxProfileRepository } from "@open-base/core/accounting/tax/infrastructure/repositories/tax-profile.repository"

// @authorization permission - 在籍と消費税の参照権限を検査し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("tax:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const taxProfileRepository = new TaxProfileRepository(context)
    const data = await taxProfileRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と消費税の変更権限を検査し、取引先の版が最新かを保存の前に確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", taxProfileInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("tax:write", "tax:read")
    const counterparty =
      command.subject.type === "counterparty" && command.change.type !== "voided"
        ? command.subject
        : null
    if (counterparty) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const repository = new TaxProfileRepository(context)
    const recordTaxProfile = new RecordTaxProfile(context, {
      taxProfileRepository: repository,
    })
    const result = await recordTaxProfile.execute({
      ...command,
      key: key.data,
      isCounterpartyCurrent:
        counterparty !== null &&
        (await new IsCustomerVersionCurrent(context).execute({
          id: counterparty.counterparty_id,
          revision: counterparty.counterparty_revision,
          name: counterparty.counterparty_name,
        })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
