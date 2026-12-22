import { z } from "zod"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"

export type JournalTaxSide = NonNullable<JournalTaxResult["debit"]>
export type JournalTaxResult = z.infer<typeof resultSchema>

const amount = z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER)

const ratio = z.strictObject({
  numerator: z.number().int().min(0),
  denominator: z.number().int().min(1),
})

const token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

/** 税率ごとに一回だけ端数処理した組。`lines` は仕訳の行の番号（0から）。 */
const group = z.strictObject({
  kind: token,
  reduced: z.boolean(),
  rate: ratio.nullable(),
  rate_percent: z.number().nullable(),
  national_rate: ratio.nullable(),
  consideration_minor: amount,
  tax_minor: amount,
  total_minor: amount,
  lines: z.array(z.number().int().min(0)),
})

/** 明細ごとに当てた税率と規則の版。`index` は仕訳の行の番号（0から）。 */
const line = z.strictObject({
  index: z.number().int().min(0),
  category: token,
  taxed_on: journalFieldRules.dateSchema,
  date_basis: token,
  transitional: z.record(token, z.string().min(1).max(40)).nullable(),
  rule_version: journalFieldRules.dateSchema,
  rate: ratio.nullable(),
  reduced: z.boolean(),
})

/** 借方か貸方の課税の行をまとめて計算した結果。 */
const side = z.strictObject({
  consideration_minor: amount,
  tax_minor: amount,
  total_minor: amount,
  groups: z.array(group),
  lines: z.array(line),
  rule_versions: z.array(journalFieldRules.dateSchema),
})

/**
 * 消費税の公開操作で計算し、仕訳の版に固定した税額。合成側が借方と貸方の課税の行ごとに
 * 計算して渡す。端数処理を省いた仕訳は自社の登録情報の端数処理と、その版を残す。
 */
const resultSchema = z.strictObject({
  price_basis: z.enum(["exclusive", "inclusive"]),
  rounding: z.enum(["floor", "ceil", "half_up"]),
  rounding_source: z.enum(["entry", "profile"]),
  profile: z.strictObject({ id: z.uuid(), revision: z.number().int().min(1) }).nullable(),
  debit: side.nullable(),
  credit: side.nullable(),
})
export const journalTaxRules = Object.freeze({ resultSchema })
