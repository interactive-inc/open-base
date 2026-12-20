import { z } from "zod"
import {
  fixedAssetFiscalYearSchema,
  fixedAssetYenSchema,
} from "@open-base/core/accounting/fixed-asset/domain/fixed-asset-command"
import { FIXED_ASSET_MONTH_PATTERN } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"

const month = z.string().regex(FIXED_ASSET_MONTH_PATTERN)

/** 記録した一回の償却。保存した版から読み直すときに形を確かめる。 */
export const depreciationLineSchema = z.strictObject({
  from_month: month,
  to_month: month,
  fiscal_year: fixedAssetFiscalYearSchema,
  amount_yen: fixedAssetYenSchema,
  accumulated_yen: fixedAssetYenSchema,
  fy_accumulated_before_yen: fixedAssetYenSchema,
  revised_base_yen: fixedAssetYenSchema.nullable(),
  elapsed_months: z.number().int().nonnegative().nullable(),
  book_after_yen: fixedAssetYenSchema,
  cost_yen: fixedAssetYenSchema,
})

/** 仕訳の下書きの一行の役割。合成側が `FIXED_ASSET_JOURNAL_ACCOUNTS` の勘定科目に置き換える。 */
export const FIXED_ASSET_JOURNAL_ROLES = [
  "depreciation",
  "accumulated",
  "asset",
  "proceeds",
  "gain",
  "loss",
] as const
export type FixedAssetJournalRole = (typeof FIXED_ASSET_JOURNAL_ROLES)[number]

export type FixedAssetJournalLine = Readonly<{
  role: FixedAssetJournalRole
  side: "debit" | "credit"
  amount_yen: number
}>

/** 下書きに結んだ仕訳。仕訳の下書きの最初の版を指す。 */
export const fixedAssetJournalEntrySchema = z.strictObject({
  id: z.uuid(),
  revision: z.literal(1),
})

/** 額が正の行だけを残す。仕訳の明細は正の額だけを持つ。 */
export const journalLinesOf = (lines: readonly FixedAssetJournalLine[]) =>
  lines.filter((line) => line.amount_yen > 0)

/**
 * 仕訳と帳簿へ渡す下書きの材料。業務context同士は依存しないため、合成側が役割を勘定科目に置き換えて
 * 仕訳の公開操作に渡す。`source` は元の記録で、同じ記録から下書きを二つ作らない。
 */
export type FixedAssetJournalDraft = Readonly<{
  entry_id: string
  entry_date: string
  description: string
  lines: readonly FixedAssetJournalLine[]
  source: Readonly<{ context: string; record_id: string; revision: number }>
  reason: string
}>
