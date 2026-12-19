import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareTaxActor } from "@/api/http/prepare-tax-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { taxProfileCommandSchema } from "@open-base/core/accounting/tax/domain/tax-profile-command"
import { saveTaxProfile } from "@open-base/core/accounting/tax/application/save-tax-profile"
import { TaxProfileRepository } from "@open-base/core/accounting/tax/infrastructure/repositories/tax-profile.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と消費税の参照権限を検査し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareTaxActor(c, "tax:read")
    const query = c.req.valid("query")
    const data = await new TaxProfileRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と消費税の変更権限を検査し、取引先の版を同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", taxProfileCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareTaxActor(c, "tax:write")
    const repository = new TaxProfileRepository(actor)
    const result = await saveTaxProfile(repository, command, key.data, actor.references)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
