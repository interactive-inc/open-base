import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { factory } from "@/api/http/factory"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ReadPayrollTotals } from "@open-base/core/accounting/payroll/interface/queries/read-payroll-totals"

const month = z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)

const querySchema = z
  .strictObject({ from: month, to: month })
  .refine((query) => query.from <= query.to)

// @authorization permission - 在籍と全員の給与の結果の参照権限を検査し、最新の版だけを支給した月と種類ごとに合計して、数えた結果の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("payroll:read")
    const data = await new ReadPayrollTotals(withRevisionAccess(c, actor)).execute(
      c.req.valid("query"),
    )
    return c.json({ data })
  },
)
