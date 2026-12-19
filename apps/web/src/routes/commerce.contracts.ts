import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareContractActor } from "@/api/http/prepare-contract-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { contractCommandSchema } from "@open-base/core/commerce/contract/domain/contract-command"
import { saveContract } from "@open-base/core/commerce/contract/application/save-contract"
import { ContractRepository } from "@open-base/core/commerce/contract/infrastructure/repositories/contract.repository"

const factory = createFactory<HonoEnv>()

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
    const actor = await prepareContractActor(c, "contract:read")
    const repository = new ContractRepository(actor)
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
  zValidator("json", contractCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareContractActor(c, "contract:write")
    const repository = new ContractRepository(actor)
    const result = await saveContract(repository, command, key.data, actor.requireReferences)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
