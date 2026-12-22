import { orderingInputRules } from "@open-base/core/commerce/purchase/lib/ordering/ordering-input-rules"
import { purchaseFields } from "@open-base/core/commerce/purchase/lib/purchase-fields"
import { PurchaseChangeValue } from "@open-base/core/commerce/purchase/domain/values/purchase-change.value"
import { z } from "zod"

export const purchaseInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: purchaseFields.text,
    purpose: purchaseFields.note,
    counterparty_id: z.uuid(),
    counterparty_revision: z.number().int().min(1).max(2147483647),
    counterparty_name: purchaseFields.text,
    contract: z
      .strictObject({ id: z.uuid(), revision: z.number().int().min(1).max(2147483647) })
      .nullable(),
    kind: z.enum(orderingInputRules.PURCHASE_KINDS),
    currency: z.string().regex(/^[A-Z]{3}$/),
    lines: z.array(purchaseFields.line).min(1).max(50),
    total_minor: purchaseFields.money,
    scale: purchaseFields.scale,
    notice: purchaseFields.notice.nullable(),
    receipts: z.array(purchaseFields.receipt).max(20),
    inspections: z.array(purchaseFields.inspection).max(20),
    nonconformities: z.array(purchaseFields.nonconformity).max(20),
    negotiations: z.array(purchaseFields.negotiation).max(20),
    payment: purchaseFields.payment.nullable(),
    status: z.enum(["requested", "ordered", "received", "redo", "accepted", "cancelled"]),
    change: purchaseFields.change,
    reason: purchaseFields.note,
  })
  .refine(PurchaseChangeValue.isConsistent, "inconsistent purchase")
