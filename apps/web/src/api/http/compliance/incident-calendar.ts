import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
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
  const raw = c.env.INCIDENT_CLOSED_DATES?.trim()
  const parsed = z
    .array(z.iso.date())
    .max(1000)
    .safeParse(raw ? raw.split(",").map((item) => item.trim()) : [])
  if (!parsed.success) {
    throw new HTTPException(503, { message: "incident_closed_dates_invalid" })
  }
  return {
    today,
    dateOf: c.var.businessDateOf,
    additionalClosedDates: new Set(parsed.data),
    gdprApplies: parseIncidentGdprApplies(c.env.INCIDENT_GDPR_APPLIES),
  }
}
