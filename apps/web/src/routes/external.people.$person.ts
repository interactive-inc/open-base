import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { PersonReferences } from "@/api/http/external/person-references"
import { DeletePerson } from "@open-base/core/external/person/application/delete-person"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"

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
    const actor = await c.var.requireEmployedActor("person:write", "person:read")
    const references = new PersonReferences(c)
    const context = withRevisionAccess(c, actor)
    const peopleRepository = new PersonRepository(context)
    const deletePerson = new DeletePerson(context, {
      peopleRepository,
      ...references.deletion,
    })
    const result = await deletePerson.execute({
      id: c.req.valid("param").person,
      ...c.req.valid("query"),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
