import { HTTPException } from "hono/http-exception"

export function parseShareholderCertificatesIssued(raw: string | undefined) {
  const value = raw?.trim() ?? ""
  if (value === "" || value === "false") {
    return false
  }
  if (value === "true") {
    return true
  }
  throw new HTTPException(503, { message: "shareholder_certificate_setting_invalid" })
}
