import { HTTPException } from "hono/http-exception"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { readConfirmedOrder } from "@open-base/core/commerce/order/interface/queries/read-confirmed-order"

export function prepareProjectAllocation(
  db: D1Database,
  permissions: ReadonlySet<string>,
  enabledOptInApps: string | undefined,
) {
  return async (
    orderId: string,
    lineNumber: number,
    customerId: string,
    offeringId: string | null,
  ) => {
    const disabled = resolveDisabledFeatureKeys({
      enabledOptInApps,
      disabledDefaultApps: undefined,
    })
    if (
      disabled.includes("sales") ||
      !["order:read", "opportunity:read", "quotation:read"].every((key) => permissions.has(key))
    )
      throw new HTTPException(403, { message: "order_reference_forbidden" })
    const invalid = () => new HTTPException(409, { message: "order_reference_invalid" })
    const result = await readConfirmedOrder(db, orderId, lineNumber)
    if (!result || result.customerId !== customerId || result.offeringId !== offeringId)
      throw invalid()
    return { guard: result.guard, quantity: result.quantity }
  }
}
