import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"
import { JournalBookAdapter } from "@open-base/core/accounting/journal/infrastructure/adapters/journal-book.adapter"

const querySchema = z
  .strictObject({
    account_code: journalFieldRules.codeSchema,
    sub_account_code: journalFieldRules.codeSchema.optional(),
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
    const actor = await c.var.requireEmployedActor("journal:read")
    const context = withRevisionAccess(c, actor)
    const journalBookAdapter = new JournalBookAdapter(context)
    const result = await journalBookAdapter.ledger(c.req.valid("query"))
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
