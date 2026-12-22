/**
 * 承認の申請の本文。仕訳の計上、月と年度の締め、締めの解除を同じ手続きで判断し、`journal_action` で
 * 区別する。版は追記だけで変えないため、記録の識別子と版で承認する内容が一つに決まる。
 * `journal_terms` は判断の画面に出す要約で、明細は件数だけを載せる。
 */
export type JournalApprovalPayload = Readonly<{
  journal_action: "post" | "close" | "reopen"
  journal_record_id: string
  journal_record_revision: number
  journal_terms: string
}>

function payload(
  action: JournalApprovalPayload["journal_action"],
  record: Readonly<{ id: string; expected_revision: number }>,
  terms: Readonly<Record<string, string | number | null>>,
): JournalApprovalPayload {
  return {
    journal_action: action,
    journal_record_id: record.id,
    journal_record_revision: record.expected_revision + 1,
    journal_terms: JSON.stringify(terms),
  }
}
export const journalApprovalRules = Object.freeze({ payload })
