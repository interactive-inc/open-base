import { requireUnallocatedOrder } from "@/contexts/operations/projects/interface/queries/require-unallocated-order"
import { HTTPException } from "hono/http-exception"
import { openSystemProposals } from "@/contexts/system/workflow/interface/operations/open-system-proposals"
import { prepareSystemCaseReadGuard } from "@/contexts/system/workflow/interface/operations/prepare-system-case-read-guard"
import { readSubmittedQuotation } from "@/contexts/sales/quotations/interface/queries/read-submitted-quotation"
import type { OrderCommand } from "@/contexts/sales/orders/domain/order-command"
import type { QuotationCommand } from "@/contexts/sales/quotations/domain/quotation-command"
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
  const env = { DB: db }
  const query = openSystemProposals({ env, visibleCompletionOperationKeys: [null] })
  const initial = await query.findByNumber(order.application_number)
  if (initial instanceof Error) throw unavailable()
  if (!initial) throw invalid()
  const guard = await prepareSystemCaseReadGuard(
    { env },
    { caseId: initial.caseId, accountId, at: now },
  )
  if (guard instanceof Error) throw unavailable()
  const proposal = await query.findByNumber(order.application_number)
  if (proposal instanceof Error) throw unavailable()
  if (!proposal || proposal.caseId !== initial.caseId) throw invalid()
  const decisions = await query.listAttestations(proposal.caseId)
  if (decisions instanceof Error) throw unavailable()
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
    references: [guard(now), current.guard, ...requireQuotation(current.quote)],
  }
}
