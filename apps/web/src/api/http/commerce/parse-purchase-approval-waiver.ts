import { HTTPException } from "hono/http-exception"

/** `PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT` の値。未設定なら省かず、すべての発注に承認を求める。形が違えば例外。 */
export function parsePurchaseApprovalWaiver(raw: string | undefined) {
  const value = raw?.trim() ?? ""
  if (value === "" || value === "false") {
    return false
  }
  if (value === "true") {
    return true
  }
  throw new HTTPException(503, { message: "purchase_approval_waiver_setting_invalid" })
}
