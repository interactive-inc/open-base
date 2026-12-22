import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { personFailure, PersonReferences } from "@/api/http/person-references"
import { personRegistrationSchema } from "@open-base/core/external/person/interface/person-registration.schema"
import { RegisterPerson } from "@open-base/core/external/person/application/register-person"
import { PersonRegistrationRepository } from "@open-base/core/external/person/infrastructure/repositories/person-registration.repository"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"

// @authorization permission - 在籍と社外の人物の参照と変更の権限を検査し、外部リンクの一致だけで人物を探し、氏名やメールアドレスの似方では統合しない。社内の人のメールアドレスは持たせない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", personRegistrationSchema),
  async (c) => {
    const registration = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await c.var.requireEmployedActor("person:write", "person:read")
    const context = withRevisionAccess(c, actor)
    const references = new PersonReferences(context)
    const peopleRepository = new PersonRepository(context)
    const registrationsRepository = new PersonRegistrationRepository(context)
    const registerPerson = new RegisterPerson(context, {
      peopleRepository,
      externalEmailGuard: (emails) =>
        references.externalEmailGuard(
          emails,
          c.var.businessDateOf(actor.now.toISOString()),
          actor.guards,
        ),
      registrationsRepository,
      newId: () => crypto.randomUUID(),
    })
    const result = await registerPerson.execute({ ...registration, key: key.data })
    if (typeof result === "string") personFailure(result)
    if ("failure" in result)
      return c.json({ error: result.failure, person_ids: result.person_ids }, 409)
    return c.json(result)
  },
)
