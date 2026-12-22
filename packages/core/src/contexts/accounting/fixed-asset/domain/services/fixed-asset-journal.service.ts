import type { FixedAssetJournalDraft } from "@open-base/core/accounting/fixed-asset/lib/depreciation-line-rules"

type FixedAssetJournalAccounts = Readonly<{
  depreciation: string
  accumulated: string
  asset: string
  proceeds: string
  gain: string
  loss: string
}>
/** 役割を勘定科目に置き換えた仕訳の下書き。税の行を持たず、証憑も結ばない。 */
export class FixedAssetJournal {
  entry(draft: FixedAssetJournalDraft, accounts: FixedAssetJournalAccounts) {
    return {
      id: draft.entry_id,
      expected_revision: 0,
      entry_date: draft.entry_date,
      description: draft.description,
      counterparty: null,
      lines: draft.lines.map((line) => ({
        side: line.side,
        account_code: accounts[line.role],
        sub_account_code: null,
        amount_minor: line.amount_yen,
        role: "amount" as const,
        tax: null,
        memo: null,
      })),
      tax: null,
      source: draft.source,
      corrects: null,
      evidence: [],
      status: "draft",
      change: { type: "drafted" },
      reason: draft.reason,
    }
  }
}
