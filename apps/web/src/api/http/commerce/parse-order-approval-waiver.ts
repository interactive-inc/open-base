import { HTTPException } from "hono/http-exception"

/** `ORDER_APPROVAL_WAIVED_AT_LIST_PRICE` の値。未設定なら省かず、すべての受注に承認を求める。形が違えば例外。 */
export function parseOrderApprovalWaiver(raw: string | undefined) {
  const value = raw?.trim() ?? ""
  if (value === "" || value === "false") {
    return false
  }
  if (value === "true") {
    return true
  }
  throw new HTTPException(503, { message: "order_approval_waiver_setting_invalid" })
}
