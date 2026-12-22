/**
 * 承認の申請の本文。予算の確定を判断する。版は追記だけで変えないため、予算の識別子と下書きの版で承認する内容が
 * 一つに決まる。`budget_terms` は判断の画面に出す要約で、明細は件数と合計だけを載せる。
 */
export type BudgetApprovalPayload = Readonly<{
  budget_action: "confirm"
  budget_record_id: string
  budget_record_revision: number
  budget_terms: string
}>

function payload(
  record: Readonly<{ id: string; expected_revision: number }>,
  terms: Readonly<Record<string, string | number | null>>,
): BudgetApprovalPayload {
  return {
    budget_action: "confirm",
    budget_record_id: record.id,
    budget_record_revision: record.expected_revision + 1,
    budget_terms: JSON.stringify(terms),
  }
}
export const budgetApprovalRules = Object.freeze({ payload })
