import { z } from "zod"

type Props = Readonly<{
  target: { id: string; revision: number; starts_on: string; ends_on: string; amount_yen: number }
  probability: {
    id: string
    revision: number
    rates: { lead: number; qualified: number; negotiating: number }
  }
  as_of: string
  as_of_date: string
  forecast: {
    total_yen: number
    unpriced_count: number
    ordered_count: number
    lines: {
      opportunity_id: string
      opportunity_revision: number
      stage: "lead" | "qualified" | "negotiating"
      expected_close_on: string
      amount_yen: number | null
      rate: number
      weighted_yen: number
    }[]
  }
  actual: {
    total_yen: number
    other_currency_count: number
    orders: {
      order_id: string
      order_revision: 1
      opportunity_id: string
      confirmed_on: string
      total_yen: number
    }[]
  }
  projected_yen: number
  gap_yen: number
}>

const id = z.uuid()

const revision = z.number().int().min(1).max(2147483647)

/** 円の整数。浮動小数点の端数を持たない。 */
const yen = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

const rate = z.number().int().min(0).max(100)

const count = z.number().int().nonnegative()

const schema = z.strictObject({
  target: z.strictObject({
    id,
    revision,
    starts_on: z.iso.date(),
    ends_on: z.iso.date(),
    amount_yen: yen,
  }),
  probability: z.strictObject({
    id,
    revision,
    rates: z.strictObject({ lead: rate, qualified: rate, negotiating: rate }),
  }),
  /** 商談と受注を読んだ時刻と、その会社の日付。 */
  as_of: z.iso.datetime(),
  as_of_date: z.iso.date(),
  forecast: z.strictObject({
    /** 各商談の重み付けした額の合計。 */
    total_yen: yen,
    /** 金額の無い商談の数。見込みには0円で数える。 */
    unpriced_count: count,
    /** 確定した受注を持つため見込みから外した商談の数。実績で数える。 */
    ordered_count: count,
    lines: z.array(
      z.strictObject({
        opportunity_id: id,
        opportunity_revision: revision,
        stage: z.enum(["lead", "qualified", "negotiating"]),
        expected_close_on: z.iso.date(),
        amount_yen: yen.nullable(),
        rate,
        weighted_yen: yen,
      }),
    ),
  }),
  actual: z.strictObject({
    /** 期間に確定した円の受注の合意した総額の合計。 */
    total_yen: yen,
    /** 期間に確定した円以外の受注の数。実績に数えない。 */
    other_currency_count: count,
    orders: z.array(
      z.strictObject({
        order_id: id,
        order_revision: z.literal(1),
        opportunity_id: id,
        confirmed_on: z.iso.date(),
        total_yen: yen,
      }),
    ),
  }),
  /** 実績と見込みの合計。 */
  projected_yen: yen,
  /** 目標から実績と見込みの合計を引いた額。負なら目標を上回る見通し。 */
  gap_yen: z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
})

/**
 * 達成の見通し。計算に使った目標と確度の版、時点、見込みに数えた商談の版、実績に数えた受注を含め、同じ入力から
 * 同じ結果を再現できるようにする。金額はすべて円の整数。
 */
export class TargetOutlookValue {
  readonly target
  readonly probability
  readonly as_of
  readonly as_of_date
  readonly forecast
  readonly actual
  readonly projected_yen
  readonly gap_yen

  constructor(props: Props) {
    const value = schema.parse(props)

    this.target = value.target
    this.probability = value.probability
    this.as_of = value.as_of
    this.as_of_date = value.as_of_date
    this.forecast = value.forecast
    this.actual = value.actual
    this.projected_yen = value.projected_yen
    this.gap_yen = value.gap_yen
    Object.freeze(this)
  }
}
