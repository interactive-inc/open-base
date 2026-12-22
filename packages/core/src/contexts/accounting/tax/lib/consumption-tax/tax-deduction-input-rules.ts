import { z } from "zod"
import { TaxRateRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-rate.rule"
import { taxLineRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-line-rules"

type TaxDeductionFields = z.infer<typeof taxDeductionFieldsSchema>
export type TaxDeductionInput = z.infer<typeof taxDeductionInputSchema>

const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)

/**
 * 適格請求書の発行者でない相手からの仕入の上限を数える課税期間。`prior_inclusive_minor` は、
 * この課税期間に同じ相手から既に仕入れた額（税込）の合計。数えるのは呼び出し側で、基盤は受け取って当てる。
 */
const taxDeductionPeriodSchema = z.strictObject({
  starts_on: taxLineRules.taxDateSchema,
  prior_inclusive_minor: money,
})

/** 一つの仕入の控除できる割合を求める入力の項目。相手の登録の有無は取引の日付で判定した結果を渡す。 */
const taxDeductionFieldsSchema = z.strictObject({
  category: z.enum(TaxRateRules.TAX_CATEGORIES),
  taxed_on: taxLineRules.taxDateSchema,
  inclusive_minor: money,
  supplier: z.enum(["registered", "unregistered"]),
  /** 帳簿と、法令が求める請求書等を保存しているか。保存しない仕入は控除しない（消費税法30条7項）。 */
  records_kept: z.boolean(),
  period: taxDeductionPeriodSchema.nullable(),
})

/** 登録の無い相手は上限を数えるため課税期間が要り、課税期間は取引の日付より後に始まらない。 */
function isCompleteDeduction(
  this: void,
  input: Pick<TaxDeductionFields, "taxed_on" | "supplier" | "period">,
) {
  if (input.period === null) {
    return input.supplier === "registered"
  }
  return input.period.starts_on <= input.taxed_on
}

const taxDeductionInputSchema = taxDeductionFieldsSchema.refine(
  isCompleteDeduction,
  "period required for unregistered suppliers and must start on or before the transaction",
)

/**
 * API、CLI、MCPで受ける形。相手は登録情報のある取引先の識別子で指定するか、取引の日付で判定した
 * 登録の有無を直接渡す。取引先を指定すると、基盤が登録情報からその日の登録の有無を判定する。
 */
const taxDeductionRequestSchema = taxDeductionFieldsSchema.omit({ supplier: true }).extend({
  supplier: z.union([
    z.strictObject({ counterparty_id: z.uuid() }),
    z.enum(["registered", "unregistered"]),
  ]),
})
export const taxDeductionInputRules = Object.freeze({
  taxDeductionPeriodSchema,
  taxDeductionFieldsSchema,
  isCompleteDeduction,
  taxDeductionInputSchema,
  taxDeductionRequestSchema,
})
