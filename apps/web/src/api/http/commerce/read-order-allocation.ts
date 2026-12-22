import type { Context } from "@open-base/core/lib/database/execution-context"
import { HTTPException } from "hono/http-exception"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { ReadConfirmedOrder } from "@open-base/core/commerce/order/interface/queries/read-confirmed-order"

export function readOrderAllocation(
  c: Context,
  permissions: ReadonlySet<string>,
  enabledOptInApps: string | undefined,
) {
  return async (orderId: string, lineNumber: number) => {
    const disabled = resolveDisabledFeatureKeys({
      enabledOptInApps,
      disabledDefaultApps: undefined,
    })
    if (
      disabled.includes("order") ||
      !["order:read", "opportunity:read", "quotation:read"].every((key) => permissions.has(key))
    ) {
      throw new HTTPException(403, { message: "order_reference_forbidden" })
    }
    const orders = new ReadConfirmedOrder(c)
    return orders.execute({ id: orderId, lineNumber })
  }
}
