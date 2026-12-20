import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { prepareJournalTax } from "@/api/http/prepare-journal-tax"
import type { FixedAssetJournalPreparation } from "@open-base/core/accounting/fixed-asset/application/save-fixed-asset"
import type { FixedAssetJournalDraft } from "@open-base/core/accounting/fixed-asset/domain/schemas/depreciation-line.schema"
import { openJournalDrafts } from "@open-base/core/accounting/journal/interface/operations/open-journal-drafts"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const code = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
const accountsSchema = z.strictObject({
  depreciation: code,
  accumulated: code,
  asset: code,
  proceeds: code,
  gain: code,
  loss: code,
})
type FixedAssetJournalAccounts = z.infer<typeof accountsSchema>

/**
 * `FIXED_ASSET_JOURNAL_ACCOUNTS` の勘定科目。`depreciation=650,accumulated=169,asset=160,proceeds=100,gain=710,loss=750`
 * の形で、減価償却費、減価償却累計額、資産の科目、売却額を受ける科目、売却の益と損の科目を指定する。未設定ならnull、
 * 形が違えば例外。
 */
export function parseFixedAssetJournalAccounts(value: string | undefined) {
  if (value === undefined || value.trim() === "") return null
  const pairs = value.split(",").map((pair) => pair.trim().split("="))
  const parsed = accountsSchema.safeParse(
    Object.fromEntries(pairs.map(([key, account]) => [key?.trim(), account?.trim()])),
  )
  if (!parsed.success || pairs.some((pair) => pair.length !== 2))
    throw new HTTPException(503, { message: "fixed_asset_journal_unavailable" })
  return parsed.data
}

/** 役割を勘定科目に置き換えた仕訳の下書き。税の行を持たず、証憑も結ばない。 */
export function fixedAssetJournalEntry(
  draft: FixedAssetJournalDraft,
  accounts: FixedAssetJournalAccounts,
) {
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

/**
 * 償却と除却の記録から、仕訳の下書きを同じバッチに並べる文を作る準備。`journal` の機能が有効で、
 * `FIXED_ASSET_JOURNAL_ACCOUNTS` を設定したときだけ作る。下書きは計上しない。
 */
export function prepareFixedAssetJournal(
  actor: CatalogStorageContext & Readonly<{ permissionKeys: ReadonlySet<string> }>,
  disabled: readonly string[],
  setting: string | undefined,
): FixedAssetJournalPreparation | null {
  if (disabled.includes("journal")) return null
  const accounts = parseFixedAssetJournalAccounts(setting)
  if (!accounts) return null
  return {
    entryId: crypto.randomUUID(),
    open: async (draft, key) => {
      const drafts = openJournalDrafts(actor, {
        accountId: actor.accountId,
        tax: prepareJournalTax(actor, disabled),
        references: async () => [],
      })
      const prepared = await drafts.prepare(fixedAssetJournalEntry(draft, accounts), key)
      return typeof prepared === "string" ? prepared : prepared.statements
    },
  }
}
