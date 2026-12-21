import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { personFailure, preparePersonActor } from "@/api/http/prepare-person-actor"
import { personRegistrationSchema } from "@open-base/core/external/person/domain/person-command"
import { registerPerson } from "@open-base/core/external/person/application/register-person"
import { PersonRegistrationRepository } from "@open-base/core/external/person/infrastructure/repositories/person-registration.repository"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と社外の人物の参照と変更の権限を検査し、外部リンクの一致だけで人物を探し、氏名やメールアドレスの似方では統合しない。社内の人のメールアドレスでは作らず足さない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", personRegistrationSchema),
  async (c) => {
    const registration = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await preparePersonActor(c, "person:write")
    const result = await registerPerson(
      {
        people: new PersonRepository(actor),
        registrations: new PersonRegistrationRepository(actor),
        staff: actor.staff,
        newId: () => crypto.randomUUID(),
      },
      registration,
      key.data,
    )
    if (typeof result === "string") personFailure(result)
    if ("failure" in result)
      return c.json({ error: result.failure, person_ids: result.person_ids }, 409)
    return c.json(result)
  },
)
