import { z } from "zod"

type Props = Readonly<{
  target: { id: string; revision: number; starts_on: string; ends_on: string; amount_yen: number }
  as_of: string
  as_of_date: string
  forecast: {
    total_yen: number
    unpriced_count: number
    lines: {
      opportunity_id: string
      opportunity_revision: number
      stage_id: string
      stage_name: string
      close_on: string
      amount_yen: number | null
      rate: number
      weighted_yen: number
    }[]
  }
  actual: {
    total_yen: number
    unpriced_count: number
    lines: {
      opportunity_id: string
      opportunity_revision: number | null
      close_on: string | null
      amount_yen: number | null
    }[]
  }
  projected_yen: number
  gap_yen: number
}>

const id = z.uuid()

const revision = z.number().int().min(1).max(2147483647)

/** 円の整数。浮動小数点の端数を持たない。 */
const yen = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

const count = z.number().int().nonnegative()

const schema = z.strictObject({
  target: z.strictObject({
    id,
    revision,
    starts_on: z.iso.date(),
    ends_on: z.iso.date(),
    amount_yen: yen,
  }),
  /** 商談を読んだ時刻と、その会社の日付。 */
  as_of: z.iso.datetime(),
  as_of_date: z.iso.date(),
  forecast: z.strictObject({
    /** 進行中の各商談の重み付けした額の合計。 */
    total_yen: yen,
    /** 金額の無い商談の数。0円で数える。 */
    unpriced_count: count,
    lines: z.array(
      z.strictObject({
        opportunity_id: id,
        opportunity_revision: revision,
        /** 読んだ時の段階と、その名前と確度。後で段階を直しても変わらない。 */
        stage_id: id,
        stage_name: z.string(),
        close_on: z.iso.date(),
        amount_yen: yen.nullable(),
        rate: z.number().int().min(0).max(100),
        weighted_yen: yen,
      }),
    ),
  }),
  actual: z.strictObject({
    /** 受注の段階の各商談の金額の合計。 */
    total_yen: yen,
    /** 金額の無い商談の数。0円で数える。 */
    unpriced_count: count,
    lines: z.array(
      z.strictObject({
        opportunity_id: id,
        /** 実績を受注の台帳から数えていた頃の写しでは、商談の版と期日が `null` で、金額はその商談の受注の合計になる。 */
        opportunity_revision: revision.nullable(),
        close_on: z.iso.date().nullable(),
        amount_yen: yen.nullable(),
      }),
    ),
  }),
  /** 実績と見込みの合計。 */
  projected_yen: yen,
  /** 目標から実績と見込みの合計を引いた額。負なら目標を上回る見通し。 */
  gap_yen: z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
})

/**
 * 達成の見通し。計算に使った目標の版、時点、見込みと実績に数えた商談の版、見込みに使った段階の確度を含め、同じ入力から
 * 同じ結果を再現できるようにする。金額はすべて円の整数。
 */
export class TargetOutlookValue {
  readonly target
  readonly as_of
  readonly as_of_date
  readonly forecast
  readonly actual
  readonly projected_yen
  readonly gap_yen

  constructor(props: Props) {
    const value = schema.parse(props)

    this.target = value.target
    this.as_of = value.as_of
    this.as_of_date = value.as_of_date
    this.forecast = value.forecast
    this.actual = value.actual
    this.projected_yen = value.projected_yen
    this.gap_yen = value.gap_yen
    Object.freeze(this)
  }
}
