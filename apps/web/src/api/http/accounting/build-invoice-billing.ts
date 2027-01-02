import type { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrepareBillingPlanInvoice } from "@open-base/core/accounting/billing/interface/operations/prepare-billing-plan-invoice"
import type { invoiceInputSchema } from "@/api/http/accounting/invoice-input"

/** 予定を結ぶ請求書だけ、同じ主体で予定の一回と照合し、予定を進める文を返す。 */
export async function buildInvoiceBilling(
  context: Context,
  command: z.output<typeof invoiceInputSchema>,
  key: string,
) {
  const { basis, billing_plan: plan } = command

  if (!plan || command.status === "discarded") {
    return []
  }

  return new PrepareBillingPlanInvoice(context).execute({
    key,
    planId: plan.id,
    invoice: {
      id: command.id,
      status: command.status,
      number: command.number ?? null,
      revisionOfPlan: plan.revision,
      line: plan.line,
      basis: basis
        ? { type: basis.type, id: basis.type === "order" ? basis.order_id : basis.contract_id }
        : null,
      counterpartyId: command.counterparty.id,
      issuedOn: command.issued_on,
      dueOn: command.due_on,
      priceBasis: command.price_basis,
      amountMinor: command.lines.reduce((sum, line) => sum + BigInt(line.amount_minor), 0n),
    },
  })
}
