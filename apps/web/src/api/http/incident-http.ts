import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"

/** 応答に載せる失敗の理由と状態。見つからない対象は404、人の判断の不足は403、それ以外は409。 */
export function incidentFailure(result: string): never {
  if (
    result === "incident_notification_unavailable" ||
    result === "principal_directory_unavailable" ||
    result === "employee_directory_unavailable"
  )
    throw new HTTPException(503, { message: result })
  const status = result.endsWith("_not_found")
    ? 404
    : result === "incident_human_decision_required"
      ? 403
      : 409
  throw new HTTPException(status, { message: result })
}

/** 配備の設定から、GDPRの72時間の通知の期限を示すかを読む。読めない値は設定の誤りとして止める。 */
export function parseIncidentGdprApplies(raw: string | undefined) {
  const value = raw?.trim() ?? ""
  if (value === "" || value === "false") return false
  if (value === "true") return true
  throw new HTTPException(503, { message: "incident_gdpr_setting_invalid" })
}

export function incidentCalendar(c: Context<HonoEnv>, now: Date) {
  const today = c.var.businessDateOf(now.toISOString())
  return {
    today,
    dateOf: c.var.businessDateOf,
    gdprApplies: parseIncidentGdprApplies(c.env.INCIDENT_GDPR_APPLIES),
  }
}
