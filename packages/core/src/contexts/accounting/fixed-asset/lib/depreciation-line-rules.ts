import { z } from "zod"
import { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import { fixedAssetMonthRules } from "@open-base/core/accounting/fixed-asset/lib/depreciation/fixed-asset-month-rules"

type FixedAssetJournalRole = (typeof FIXED_ASSET_JOURNAL_ROLES)[number]

export type FixedAssetJournalLine = Readonly<{
  role: FixedAssetJournalRole
  side: "debit" | "credit"
  amount_yen: number
}>

/**
 * 仕訳と帳簿へ渡す下書きの材料。`FixedAssetJournal` が役割を勘定科目に置き換え、仕訳の公開操作に渡す。
 *`source` は元の記録で、同じ記録から下書きを二つ作らない。
 */
export type FixedAssetJournalDraft = Readonly<{
  entry_id: string
  entry_date: string
  description: string
  lines: readonly FixedAssetJournalLine[]
  source: Readonly<{ context: string; record_id: string; revision: number }>
  reason: string
}>

const month = z.string().regex(fixedAssetMonthRules.FIXED_ASSET_MONTH_PATTERN)

/** 記録した一回の償却。保存した版から読み直すときに形を確かめる。 */
const schema = z.strictObject({
  from_month: month,
  to_month: month,
  fiscal_year: FixedAssetChangeValue.fiscalYearSchema,
  amount_yen: FixedAssetChangeValue.yenSchema,
  accumulated_yen: FixedAssetChangeValue.yenSchema,
  fy_accumulated_before_yen: FixedAssetChangeValue.yenSchema,
  revised_base_yen: FixedAssetChangeValue.yenSchema.nullable(),
  elapsed_months: z.number().int().nonnegative().nullable(),
  book_after_yen: FixedAssetChangeValue.yenSchema,
  cost_yen: FixedAssetChangeValue.yenSchema,
})

/** 仕訳の下書きの一行の役割。`FixedAssetJournal` が `FIXED_ASSET_JOURNAL_ACCOUNTS` の勘定科目に置き換える。 */
const FIXED_ASSET_JOURNAL_ROLES = [
  "depreciation",
  "accumulated",
  "asset",
  "proceeds",
  "gain",
  "loss",
] as const

/** 下書きに結んだ仕訳。仕訳の下書きの最初の版を指す。 */
const fixedAssetJournalEntrySchema = z.strictObject({
  id: z.uuid(),
  revision: z.literal(1),
})

/** 額が正の行だけを残す。仕訳の明細は正の額だけを持つ。 */
const journalLinesOf = (lines: readonly FixedAssetJournalLine[]) =>
  lines.filter((line) => line.amount_yen > 0)
export const depreciationLineRules = Object.freeze({
  schema,
  FIXED_ASSET_JOURNAL_ROLES,
  fixedAssetJournalEntrySchema,
  journalLinesOf,
})
