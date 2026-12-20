import { saveContact } from "@open-base/core/external/contact/application/save-contact"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareContactActor } from "@/api/http/prepare-contact-actor"
import { contactCommandSchema } from "@open-base/core/external/contact/domain/contact-command"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と社外担当者台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareContactActor(c, "contact:read")
    const repository = new ContactRepository(actor)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と社外担当者台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", contactCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareContactActor(c, "contact:write")
    const repository = new ContactRepository(actor)
    const result = await saveContact(repository, command, key.data, actor.requireParties)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
