import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)

/**
 * 一つの仕入の控除できる割合を求める入力。相手は登録情報のある取引先の識別子で指定するか、取引の日付で判定した
 * 登録の有無を直接渡す。取引先を指定すると、基盤が登録情報からその日の登録の有無を判定する。
 */
export const taxDeductionInputSchema = z.strictObject({
  category: z.enum([
    "standard",
    "reduced_food",
    "reduced_newspaper",
    "exempt",
    "out_of_scope",
    "zero_rated",
  ]),
  taxed_on: date,
  inclusive_minor: money,
  records_kept: z.boolean(),
  period: z.strictObject({ starts_on: date, prior_inclusive_minor: money }).nullable(),
  supplier: z.union([
    z.strictObject({ counterparty_id: z.uuid().lowercase() }),
    z.enum(["registered", "unregistered"]),
  ]),
})
