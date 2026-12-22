import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { linkedCatalogQuerySchema } from "@/api/http/linked-catalog-query.schema"
import { PersonReferences } from "@/api/http/external/person-references"
import { PersonChangeValue } from "@open-base/core/external/person/domain/values/person-change.value"
import { RecordPerson } from "@open-base/core/external/person/application/record-person"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"

// @authorization permission - 在籍と社外の人物の参照権限を検査し、読んだ人物の識別子と版だけを監査に残し、氏名、検索語、外部リンクは残さない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", linkedCatalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("person:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const personRepository = new PersonRepository(context)
    const data = await personRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と社外の人物の参照と変更の権限を検査し、同名でも統合せずに版を足す。社内の人のメールアドレスは持たせない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", PersonChangeValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("person:write", "person:read")
    const context = withRevisionAccess(c, actor)
    const references = new PersonReferences(context)
    const peopleRepository = new PersonRepository(context)
    const recordPerson = new RecordPerson(context, {
      peopleRepository,
      externalEmailGuard: (emails) =>
        references.externalEmailGuard(
          emails,
          c.var.businessDateOf(actor.now.toISOString()),
          actor.guards,
        ),
    })
    const result = await recordPerson.execute({
      ...command,
      key: key.data,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
