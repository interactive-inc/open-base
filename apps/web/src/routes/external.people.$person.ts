import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { personFailure, preparePersonActor } from "@/api/http/prepare-person-actor"
import { deletePerson } from "@open-base/core/external/person/application/delete-person"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ person: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と社外の人物の参照と変更の権限を検査し、読んだ最新の版で人物を全ての版ごと消す。メモ、所属、連絡先、取引先、問い合わせ、個人情報の請求、株主名簿からの参照が残れば断り、版と参照を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await preparePersonActor(c, "person:write")
    const result = await deletePerson(
      { people: new PersonRepository(actor) },
      { id: c.req.valid("param").person, ...c.req.valid("query") },
      actor.deletion,
    )
    if (typeof result === "string") personFailure(result)
    return c.json(result)
  },
)
