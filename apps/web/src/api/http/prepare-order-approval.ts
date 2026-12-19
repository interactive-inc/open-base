import { requireUnallocatedOrder } from "@open-base/core/work/project/interface/queries/require-unallocated-order"
import { HTTPException } from "hono/http-exception"
import { readSystemApprovalEvidence } from "@open-base/core/system/workflow/interface/operations/read-system-approval-evidence"
import { readSubmittedQuotation } from "@open-base/core/commerce/quotation/interface/queries/read-submitted-quotation"
import type { OrderCommand } from "@open-base/core/commerce/order/domain/order-command"
import type { QuotationCommand } from "@open-base/core/commerce/quotation/domain/quotation-command"
import type { prepareEmployedActor } from "@/api/http/prepare-employed-actor"

export async function prepareOrderApproval(
  actor: Awaited<ReturnType<typeof prepareEmployedActor>>,
  procedure: string | undefined,
  order: OrderCommand,
  requireQuotation: (quote: QuotationCommand) => D1PreparedStatement[],
) {
  const unavailable = () => new HTTPException(503, { message: "order_approval_unavailable" })
  const invalid = () => new HTTPException(409, { message: "order_approval_invalid" })
  if (order.status === "cancelled")
    return { evidence: null, references: [requireUnallocatedOrder(actor.db, order.id)] }
  if (!procedure) throw unavailable()
  const { db, accountId, now } = actor
  const current = await readSubmittedQuotation(db, order.quotation_id, order.quotation_revision)
  if (!current) throw invalid()
  const read = await readSystemApprovalEvidence(
    { env: { DB: db } },
    { number: order.application_number, accountId, at: now },
  )
  if (read === "approval_unavailable") throw unavailable()
  if (read === "approval_invalid") throw invalid()
  const { proposal, decisions, guard } = read
  return {
    evidence: {
      procedure,
      current: {
        payload: current.payload,
        submittedAt: current.submittedAt,
        submittedBy: current.submittedBy,
      },
      proposal,
      decisions,
    },
    references: [guard, current.guard, ...requireQuotation(current.quote)],
  }
}
