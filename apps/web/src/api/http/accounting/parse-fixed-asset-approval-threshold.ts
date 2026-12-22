import { HTTPException } from "hono/http-exception"

/** `FIXED_ASSET_APPROVAL_THRESHOLD_YEN` の基準。未設定なら0円で、すべての登録に承認を求める。形が違えば例外。 */
export function parseFixedAssetApprovalThreshold(value: string | undefined) {
  if (value === undefined || value.trim() === "") {
    return 0
  }
  const trimmed = value.trim()
  const parsed = Number(trimmed)
  if (!/^\d{1,15}$/.test(trimmed) || !Number.isSafeInteger(parsed)) {
    throw new HTTPException(503, { message: "fixed_asset_approval_threshold_unavailable" })
  }
  return parsed
}
