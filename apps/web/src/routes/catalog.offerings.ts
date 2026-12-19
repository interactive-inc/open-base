import { saveOffering } from "@open-base/core/catalog/offering/application/save-offering"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { offeringCommandSchema } from "@open-base/core/catalog/offering/domain/offering-command"
import { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と商品・サービス台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const repository = new OfferingRepository(await prepareEmployedActor(c, "offering:read"))
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と商品・サービス台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", offeringCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const repository = new OfferingRepository(await prepareEmployedActor(c, "offering:write"))
    const result = await saveOffering(repository, command, key.data)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
