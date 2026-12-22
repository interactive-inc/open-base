import { HTTPException } from "hono/http-exception"

/** `INQUIRY_RETENTION_DAYS` の日数。未設定なら null で、保存期間による消去をしない。形が違えば例外。 */
export function parseInquiryRetentionDays(value: string | undefined) {
  if (value === undefined || value.trim() === "") {
    return null
  }
  const trimmed = value.trim()
  const parsed = Number(trimmed)
  if (!/^\d{1,5}$/u.test(trimmed) || parsed < 1 || parsed > 36500) {
    throw new HTTPException(503, { message: "inquiry_retention_unavailable" })
  }
  return parsed
}
