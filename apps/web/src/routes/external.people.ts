import { personInputSchema } from "@/api/http/external/person-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { linkedCatalogQuerySchema } from "@/api/http/linked-catalog-query.schema"
import { toQueriedLink } from "@/api/http/external/to-queried-link"
import { readInternalEmails } from "@/api/http/external/read-internal-emails"
import { RecordPerson } from "@open-base/core/external/person/application/record-person"
import { PersonRegistrationRepository } from "@open-base/core/external/person/infrastructure/repositories/person-registration.repository"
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
    const data = await personRepository.list({ ...query, link: toQueriedLink(query) })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と社外の人物の参照と変更の権限を検査し、同名でも統合せずに版を足す。社内の人のメールアドレスは持たせない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", personInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("person:write", "person:read")
    const context = withRevisionAccess(c, actor)
    const peopleRepository = new PersonRepository(context)
    const registrationsRepository = new PersonRegistrationRepository(context)
    const recordPerson = new RecordPerson(context, {
      peopleRepository,
      registrationsRepository,
    })
    const result = await recordPerson.execute({
      ...command,
      key: key.data,
      today: c.var.businessDateOf(actor.now.toISOString()),
      internalEmails: await readInternalEmails(c, actor, command.links ?? []),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
