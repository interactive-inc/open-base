import { type HealthDesignation } from "@open-base/core/safety/health/lib/health-designation-rules"

/**
 * 担当者の指定を判断する申請の本文。案を書いた版を指すので、判断する内容が一つに決まる。`health_terms` は判断の画面に
 * 出す要約で、指定する従業員、立場、受け持つ範囲だけを載せ、健康の記録は載せない。
 */
type HealthApprovalPayload = Readonly<{
  health_action: "designate"
  health_designation_id: string
  health_designation_revision: number
  health_terms: string
}>

/** 案を書いた版の申請の本文。案の版のときだけ返し、それ以外は null。`revision` は案を記録した版の番号。 */
function healthApprovalPayloadOf(
  designation: Pick<HealthDesignation, "id" | "employee_id" | "role" | "scopes" | "status">,
  revision: number,
): HealthApprovalPayload | null {
  if (designation.status !== "proposed") {
    return null
  }
  return {
    health_action: "designate",
    health_designation_id: designation.id,
    health_designation_revision: revision,
    health_terms: JSON.stringify({
      employee_id: designation.employee_id,
      role: designation.role,
      scopes: designation.scopes,
    }),
  }
}
export const healthApprovalRules = Object.freeze({ healthApprovalPayloadOf })
