import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import { RecordAffiliationNote } from "@open-base/core/external/affiliation/application/record-affiliation-note"
import { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import { AffiliationNoteRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-note.repository"

const params = z.strictObject({ affiliation: z.uuid().lowercase() })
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

// @authorization permission - 在籍と所属とメモの参照権限を検査し、本文を返す前に読んだメモの識別子と版だけを監査に残し、記録できなければ返さない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "affiliation:note:read",
      "affiliation:read",
      "person:read",
      "organization:read",
    )
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const { affiliation } = c.req.valid("param")
    const query = c.req.valid("query")
    const affiliationNoteRepository = new AffiliationNoteRepository(context)
    const data = await affiliationNoteRepository.list(affiliation, query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と所属の参照、メモの参照と変更の権限を検査し、対象の所属を確かめ、本文を監査に入れずに識別子と版だけを残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", AffiliationChangeValue.affiliationNoteCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.affiliation_id !== c.req.valid("param").affiliation) {
      throw new HTTPException(400, { message: "affiliation_mismatch" })
    }
    const actor = await c.var.requireEmployedActor(
      "affiliation:note:write",
      "affiliation:read",
      "person:read",
      "organization:read",
      "affiliation:note:read",
    )
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const affiliationsRepository = new AffiliationRepository(context)
    const notesRepository = new AffiliationNoteRepository(context)
    const recordAffiliationNote = new RecordAffiliationNote(context, {
      affiliationsRepository,
      notesRepository,
    })
    const result = await recordAffiliationNote.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
