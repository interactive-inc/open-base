import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { RevenueReconciliationValue } from "@open-base/core/accounting/revenue/domain/values/revenue-reconciliation.value"
import { ReadMonthlyIncome } from "@open-base/core/accounting/journal/interface/queries/read-monthly-income"
import { ReadRevenueVersion } from "@open-base/core/accounting/revenue/interface/queries/read-revenue-version"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ReadRevenueTotals } from "@open-base/core/accounting/revenue/interface/queries/read-revenue-totals"

const month = z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)

const querySchema = z
  .strictObject({
    from: month,
    to: month,
    counterparty_id: z.uuid().lowercase().optional(),
    reconcile: z.literal("journal").optional(),
  })
  .refine(
    (query) =>
      query.from <= query.to &&
      (!query.reconcile || (query.from === query.to && query.counterparty_id === undefined)),
  )

// @authorization permission - 在籍と売上の計上の参照権限を検査し、最新の版だけを月ごとに合計して、数えた記録の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const query = c.req.valid("query")
    const actor = await c.var.requireEmployedActor(
      "revenue:read",
      ...(query.reconcile ? ["journal:read"] : []),
    )
    if (query.reconcile) {
      requireReadableFeature(c, actor, { key: "journal", message: "revenue_journal_forbidden" })
    }
    const context = withRevisionAccess(c, actor)
    const version = new ReadRevenueVersion(context)
    const before = query.reconcile ? await version.execute() : null
    const result = await new ReadRevenueTotals(context).execute({
      from: query.from,
      to: query.to,
      counterpartyId: query.counterparty_id,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    if (!query.reconcile) {
      return c.json({ data: result })
    }
    const comparison = new RevenueReconciliationValue({ totals: result })
    const books = await new ReadMonthlyIncome(context).execute({ month: query.from })
    if (books instanceof ApplicationError) {
      throw toHttpException(books)
    }
    if (before !== (await version.execute())) {
      throw toHttpException(new ConflictError("revenue_schedule_changed"))
    }
    const reconciliation = comparison.compare(books)
    if (reconciliation instanceof ApplicationError) {
      throw toHttpException(reconciliation)
    }
    return c.json({ data: result, reconciliation })
  },
)
