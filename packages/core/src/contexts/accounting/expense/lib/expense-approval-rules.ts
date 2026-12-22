/**
 * 承認の申請の本文。経費の承認と、承認した経費の取消を同じ手続きで判断し、`expense_action` で区別する。
 * 版は追記だけで変えないため、経費の識別子と版で承認する内容が一つに決まる。`expense_terms` は判断の画面に
 * 出す要約で、証憑は件数だけを載せる。証憑の中身は判断する人がSystemの添付で確かめる。
 */
export type ExpenseApprovalPayload = Readonly<{
  expense_action: "approve" | "void"
  expense_record_id: string
  expense_record_revision: number
  expense_terms: string
}>

function payload(
  action: ExpenseApprovalPayload["expense_action"],
  record: Readonly<{ id: string; expected_revision: number }>,
  terms: Readonly<Record<string, string | number | null>>,
): ExpenseApprovalPayload {
  return {
    expense_action: action,
    expense_record_id: record.id,
    expense_record_revision: record.expected_revision + 1,
    expense_terms: JSON.stringify(terms),
  }
}
export const expenseApprovalRules = Object.freeze({ payload })
