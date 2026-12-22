import { type WhistleblowingDesignation } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-designation-rules"

/**
 * 担当者の指定と解除を判断する申請の本文。案を書いた版を指すので、判断する内容が一つに決まる。
 * `whistleblowing_terms` は判断の画面に出す要約で、指定する従業員と受け持つ種類だけを載せ、通報の中身は載せない。
 */
type WhistleblowingApprovalPayload = Readonly<{
  whistleblowing_action: "designate" | "release"
  whistleblowing_designation_id: string
  whistleblowing_designation_revision: number
  whistleblowing_terms: string
}>

/**
 * 案を書いた版の申請の本文。指定の案と解除の案のときだけ返し、それ以外は null。
 * `revision` は案を記録した版の番号。
 */
function whistleblowingApprovalPayloadOf(
  designation: Pick<WhistleblowingDesignation, "id" | "employee_id" | "kinds" | "status">,
  revision: number,
): WhistleblowingApprovalPayload | null {
  const action =
    designation.status === "proposed"
      ? "designate"
      : designation.status === "release_proposed"
        ? "release"
        : null
  if (action === null) {
    return null
  }
  return {
    whistleblowing_action: action,
    whistleblowing_designation_id: designation.id,
    whistleblowing_designation_revision: revision,
    whistleblowing_terms: JSON.stringify({
      employee_id: designation.employee_id,
      kinds: designation.kinds,
    }),
  }
}
export const whistleblowingApprovalRules = Object.freeze({ whistleblowingApprovalPayloadOf })
