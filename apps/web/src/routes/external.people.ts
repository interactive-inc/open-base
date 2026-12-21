import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { linkedCatalogQuerySchema } from "@/api/http/linked-catalog-query.schema"
import { personFailure, preparePersonActor } from "@/api/http/prepare-person-actor"
import { personCommandSchema } from "@open-base/core/external/person/domain/person-command"
import { savePerson } from "@open-base/core/external/person/application/save-person"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と社外の人物の参照権限を検査し、読んだ人物の識別子と版だけを監査に残し、氏名、検索語、外部リンクは残さない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", linkedCatalogQuerySchema),
  async (c) => {
    const actor = await preparePersonActor(c, "person:read")
    const query = c.req.valid("query")
    const data = await new PersonRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と社外の人物の参照と変更の権限を検査し、同名でも統合せずに版を足す。社内の人のメールアドレスは持たせない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", personCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await preparePersonActor(c, "person:write")
    const result = await savePerson(
      { people: new PersonRepository(actor), staff: actor.staff },
      command,
      key.data,
    )
    if (typeof result === "string") personFailure(result)
    return c.json(result)
  },
)
