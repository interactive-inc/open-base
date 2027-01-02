import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { factory } from "@/api/http/factory"
import { ReadCashReconciliation } from "@open-base/core/accounting/cash/interface/queries/read-cash-reconciliation"

const querySchema = z
  .strictObject({
    account_id: z.uuid().lowercase(),
    from: z.iso.date(),
    to: z.iso.date(),
  })
  .refine((query) => query.from <= query.to)

// @authorization permission - 在籍と自社の口座の参照権限を検査し、比べた残高と入出金の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("cash:read")
    const query = c.req.valid("query")
    const data = await new ReadCashReconciliation(withRevisionAccess(c, actor)).execute({
      accountId: query.account_id,
      from: query.from,
      to: query.to,
    })
    return c.json({ data })
  },
)
