import { z } from "zod"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"

export type TargetOutlook = z.infer<typeof schema>

const id = z.uuid()

const revision = z.number().int().min(1).max(2147483647)

const count = z.number().int().nonnegative()

/**
 * 達成の見通し。計算に使った目標と確度の版、時点、見込みに数えた商談の版、実績に数えた受注を含め、同じ入力から
 * 同じ結果を再現できるようにする。金額はすべて円の整数。
 */
const schema = z.strictObject({
  target: z.strictObject({
    id: id,
    revision: revision,
    starts_on: z.iso.date(),
    ends_on: z.iso.date(),
    amount_yen: TargetChangeValue.yenSchema,
  }),
  probability: z.strictObject({
    id: id,
    revision: revision,
    rates: TargetChangeValue.ratesSchema,
  }),
  /** 商談と受注を読んだ時刻と、その会社の日付。 */
  as_of: z.iso.datetime(),
  as_of_date: z.iso.date(),
  forecast: z.strictObject({
    /** 各商談の重み付けした額の合計。 */
    total_yen: TargetChangeValue.yenSchema,
    /** 金額の無い商談の数。見込みには0円で数える。 */
    unpriced_count: count,
    /** 確定した受注を持つため見込みから外した商談の数。実績で数える。 */
    ordered_count: count,
    lines: z.array(
      z.strictObject({
        opportunity_id: id,
        opportunity_revision: revision,
        stage: z.enum(TargetChangeValue.FORECAST_STAGES),
        expected_close_on: z.iso.date(),
        amount_yen: TargetChangeValue.yenSchema.nullable(),
        rate: z.number().int().min(0).max(100),
        weighted_yen: TargetChangeValue.yenSchema,
      }),
    ),
  }),
  actual: z.strictObject({
    /** 期間に確定した円の受注の合意した総額の合計。 */
    total_yen: TargetChangeValue.yenSchema,
    /** 期間に確定した円以外の受注の数。実績に数えない。 */
    other_currency_count: count,
    orders: z.array(
      z.strictObject({
        order_id: id,
        order_revision: z.literal(1),
        opportunity_id: id,
        confirmed_on: z.iso.date(),
        total_yen: TargetChangeValue.yenSchema,
      }),
    ),
  }),
  /** 実績と見込みの合計。 */
  projected_yen: TargetChangeValue.yenSchema,
  /** 目標から実績と見込みの合計を引いた額。負なら目標を上回る見通し。 */
  gap_yen: z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
})
export const targetOutlookRules = Object.freeze({ schema })
