import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"

/** 配備の設定から、GDPRの72時間の通知の期限を示すかを読む。読めない値は設定の誤りとして止める。 */
function parseIncidentGdprApplies(raw: string | undefined) {
  const value = raw?.trim() ?? ""
  if (value === "" || value === "false") {
    return false
  }
  if (value === "true") {
    return true
  }
  throw new HTTPException(503, { message: "incident_gdpr_setting_invalid" })
}

/** 事故の期限を求める会社の暦日と、GDPRの設定。 */
export function incidentCalendar(c: Context<HonoEnv>, now: Date) {
  const today = c.var.businessDateOf(now.toISOString())
  return {
    today,
    dateOf: c.var.businessDateOf,
    gdprApplies: parseIncidentGdprApplies(c.env.INCIDENT_GDPR_APPLIES),
  }
}
