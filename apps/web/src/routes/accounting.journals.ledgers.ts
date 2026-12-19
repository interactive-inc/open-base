import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareJournalActor } from "@/api/http/prepare-journal-actor"
import { journalCodeSchema } from "@open-base/core/accounting/journal/domain/schemas/journal-field.schema"
import { JournalBookAdapter } from "@open-base/core/accounting/journal/infrastructure/adapters/journal-book.adapter"

const factory = createFactory<HonoEnv>()

const querySchema = z
  .strictObject({
    account_code: journalCodeSchema,
    sub_account_code: journalCodeSchema.optional(),
    counterparty_id: z.uuid().optional(),
    from: z.iso.date(),
    to: z.iso.date(),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => query.from <= query.to)

// @authorization permission - 在籍と仕訳の参照権限を検査し、計上した仕訳だけを集計して、読んだ仕訳の版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareJournalActor(c, "journal:read")
    const result = await new JournalBookAdapter(actor).ledger(c.req.valid("query"))
    if (result === "journal_account_not_found") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(422, { message: result })
    return c.json(result)
  },
)
