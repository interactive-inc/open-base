import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareJournalActor } from "@/api/http/prepare-journal-actor"
import { JournalBookAdapter } from "@open-base/core/accounting/journal/infrastructure/adapters/journal-book.adapter"

const factory = createFactory<HonoEnv>()

const querySchema = z
  .strictObject({ from: z.iso.date(), to: z.iso.date() })
  .refine((query) => query.from <= query.to)

// @authorization permission - 在籍と仕訳の参照権限を検査し、計上した仕訳だけを集計して、読んだ科目の版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareJournalActor(c, "journal:read")
    const result = await new JournalBookAdapter(actor).trialBalance(c.req.valid("query"))
    if (typeof result === "string") throw new HTTPException(422, { message: result })
    return c.json(result)
  },
)
