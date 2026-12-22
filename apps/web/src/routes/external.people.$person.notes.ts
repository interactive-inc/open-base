import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { PersonChangeValue } from "@open-base/core/external/person/domain/values/person-change.value"
import { RecordPersonNote } from "@open-base/core/external/person/application/record-person-note"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import { PersonNoteRepository } from "@open-base/core/external/person/infrastructure/repositories/person-note.repository"

const params = z.strictObject({ person: z.uuid().lowercase() })
const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と社外の人物とメモの参照権限を検査し、本文を返す前に読んだメモの識別子と版だけを監査に残し、記録できなければ返さない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("person:note:read", "person:read")
    const context = withRevisionAccess(c, actor)
    const { person } = c.req.valid("param")
    const query = c.req.valid("query")
    const personNoteRepository = new PersonNoteRepository(context)
    const data = await personNoteRepository.list(person, query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と社外の人物の参照、メモの参照と変更の権限を検査し、対象の人物を確かめ、本文を監査に入れずに識別子と版だけを残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", PersonChangeValue.personNoteCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.person_id !== c.req.valid("param").person) {
      throw new HTTPException(400, { message: "person_mismatch" })
    }
    const actor = await c.var.requireEmployedActor(
      "person:note:write",
      "person:read",
      "person:note:read",
    )
    const context = withRevisionAccess(c, actor)
    const peopleRepository = new PersonRepository(context)
    const notesRepository = new PersonNoteRepository(context)
    const recordPersonNote = new RecordPersonNote(context, {
      peopleRepository,
      notesRepository,
    })
    const result = await recordPersonNote.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
