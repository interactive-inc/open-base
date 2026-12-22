/**
 * 承認の申請の本文。規程か協定の版の確定を判断する。版は追記だけで変えないため、規程の識別子と下書きの版で承認する
 * 内容が一つに決まる。`regulation_terms` は判断の画面に出す要約で、本文は載せず文字数と原本の件数だけを載せる。
 */
export type RegulationApprovalPayload = Readonly<{
  regulation_action: "establish"
  regulation_record_id: string
  regulation_record_revision: number
  regulation_terms: string
}>

function regulationApprovalPayload(
  record: Readonly<{ id: string; expected_revision: number }>,
  terms: Readonly<Record<string, string | number | null>>,
): RegulationApprovalPayload {
  return {
    regulation_action: "establish",
    regulation_record_id: record.id,
    regulation_record_revision: record.expected_revision + 1,
    regulation_terms: JSON.stringify(terms),
  }
}
export const regulationApprovalRules = Object.freeze({ regulationApprovalPayload })
