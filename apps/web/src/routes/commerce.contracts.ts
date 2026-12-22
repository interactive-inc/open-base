import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { contractInputSchema } from "@/api/http/commerce/contract-input"
import { RecordContract } from "@open-base/core/commerce/contract/application/record-contract"
import { ContractRepository } from "@open-base/core/commerce/contract/infrastructure/repositories/contract.repository"

// @authorization permission - 在籍と契約台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema
      .safeExtend({ due_by: z.iso.date().optional() })
      .refine((query) => !query.history || query.due_by === undefined),
  ),
  async (c) => {
    const actor = await c.var.requireEmployedActor("contract:read")
    const context = withRevisionAccess(c, actor)
    const repository = new ContractRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と契約台帳の変更権限を検査し、取引先の参照権限と利用中の版を確かめ、原本の添付を版の追記と同じバッチで紐付ける
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", contractInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("contract:write", "contract:read")
    if (command.change.type !== "terminated" && command.change.type !== "voided") {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const repository = new ContractRepository(context)
    const recordContract = new RecordContract(context, {
      contractRepository: repository,
      isPartyActive: new IsPartyActive(context),
      isCustomerVersionCurrent: new IsCustomerVersionCurrent(context),
    })
    const result = await recordContract.execute({
      ...command,
      key: key.data,
      today: actor.now.toISOString().slice(0, 10),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
