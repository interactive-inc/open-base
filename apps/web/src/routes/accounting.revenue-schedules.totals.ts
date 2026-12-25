import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ReadRevenueTotals } from "@open-base/core/accounting/revenue/interface/queries/read-revenue-totals"

const month = z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)

const querySchema = z
  .strictObject({ from: month, to: month, counterparty_id: z.uuid().lowercase().optional() })
  .refine((query) => query.from <= query.to)

// @authorization permission - 在籍と売上の計上の参照権限を検査し、最新の版だけを月ごとに合計して、数えた記録の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("revenue:read")
    const query = c.req.valid("query")
    const result = await new ReadRevenueTotals(withRevisionAccess(c, actor)).execute({
      from: query.from,
      to: query.to,
      counterpartyId: query.counterparty_id,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json({ data: result })
  },
)
