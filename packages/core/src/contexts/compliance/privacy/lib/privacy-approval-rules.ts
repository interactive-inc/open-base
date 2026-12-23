import {
  type PrivacyNonComplianceStatus,
  type PrivacyRequestKind,
} from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"

/**
 * 承認の申請の本文。応じない部分を含めて請求を終える案を判断する。版は追記だけで変えないため、請求の識別子と案を
 * 書いた版で判断する内容が一つに決まる。`privacy_terms` は判断の画面に出す要約で、請求者の名前と連絡先は載せない。
 */
type PrivacyApprovalPayload = Readonly<{
  privacy_action: "refuse" | "partially_respond"
  privacy_record_id: string
  privacy_record_revision: number
  privacy_terms: string
}>

/** 申請の本文に写す、案を書いた版の項目。 */
type PrivacyApprovalSource = Readonly<{
  id: string
  expected_revision: number
  kind: PrivacyRequestKind
  proposal: Readonly<{ status: PrivacyNonComplianceStatus; non_compliance_reason: string }> | null
}>

const ACTIONS: Readonly<
  Record<PrivacyNonComplianceStatus, PrivacyApprovalPayload["privacy_action"]>
> = { refused: "refuse", partially_responded: "partially_respond" }

/** 案を書いた版の承認の本文。案が無ければ null。 */
function privacyApprovalPayloadOf(request: PrivacyApprovalSource): PrivacyApprovalPayload | null {
  const proposal = request.proposal
  if (proposal === null) {
    return null
  }
  return {
    privacy_action: ACTIONS[proposal.status],
    privacy_record_id: request.id,
    privacy_record_revision: request.expected_revision + 1,
    privacy_terms: JSON.stringify({
      kind: request.kind,
      status: proposal.status,
      non_compliance_reason: proposal.non_compliance_reason,
    }),
  }
}
export const privacyApprovalRules = Object.freeze({ privacyApprovalPayloadOf })
