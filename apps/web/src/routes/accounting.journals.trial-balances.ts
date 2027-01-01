import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { JournalBookAdapter } from "@open-base/core/accounting/journal/infrastructure/adapters/journal-book.adapter"

const querySchema = z
  .strictObject({
    from: z.iso.date(),
    to: z.iso.date(),
    organization_id: z.uuid().lowercase().optional(),
    tax_groups: z.literal("1").optional(),
    statements: z.literal("1").optional(),
    transfer_to: z
      .string()
      .regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
      .optional(),
  })
  .refine((query) => query.from <= query.to && !(query.organization_id && query.transfer_to))

// @authorization permission - 在籍と仕訳の参照権限を検査し、計上した仕訳だけを集計して、読んだ科目の版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("journal:read")
    const context = withRevisionAccess(c, actor)
    const journalBookAdapter = new JournalBookAdapter(context)
    const result = await journalBookAdapter.trialBalance(c.req.valid("query"))
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
