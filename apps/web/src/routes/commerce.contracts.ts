import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { ContractReferences } from "@/api/http/contract-references"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { contractInputSchema } from "@open-base/core/commerce/contract/interface/contract-input"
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

// @authorization permission - 在籍と契約台帳の変更権限を検査し、取引先と原本を同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", contractInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await c.var.requireEmployedActor("contract:write", "contract:read")
    const references = new ContractReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const repository = new ContractRepository(context)
    const recordContract = new RecordContract(context, {
      contractRepository: repository,
      prepareReferences: references.requireReferences,
    })
    const result = await recordContract.execute({ ...command, key: key.data })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
