import { ApplicationError } from "@open-base/core/lib/errors"
import { PersonAmbiguousError } from "@open-base/core/external/person/domain/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { readInternalEmails } from "@/api/http/external/read-internal-emails"
import { personRegistrationSchema } from "@/api/http/external/person-registration.schema"
import { RegisterPerson } from "@open-base/core/external/person/application/register-person"
import { PersonRegistrationRepository } from "@open-base/core/external/person/infrastructure/repositories/person-registration.repository"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"

// @authorization permission - 在籍と社外の人物の参照と変更の権限を検査し、外部リンクの一致だけで人物を探し、氏名やメールアドレスの似方では統合しない。社内の人のメールアドレスは持たせない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", personRegistrationSchema),
  async (c) => {
    const registration = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("person:write", "person:read")
    const context = withRevisionAccess(c, actor)
    const peopleRepository = new PersonRepository(context)
    const registrationsRepository = new PersonRegistrationRepository(context)
    const registerPerson = new RegisterPerson(context, {
      peopleRepository,
      registrationsRepository,
    })
    const result = await registerPerson.execute({
      ...registration,
      key: key.data,
      internalEmails: await readInternalEmails(c, actor, registration.links),
    })
    if (result instanceof PersonAmbiguousError) {
      return c.json({ error: result.message, code: result.code, person_ids: result.personIds }, 409)
    }
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
