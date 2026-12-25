import { z } from "zod"

type Props = Readonly<{
  snapshot_id: string
  as_of: string
  target_revision: number
  forecast_yen: number
  actual_yen_then: number
  projected_yen: number
}>

const yen = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

const schema = z.strictObject({
  snapshot_id: z.uuid(),
  as_of: z.iso.datetime(),
  target_revision: z.number().int().positive(),
  forecast_yen: yen,
  actual_yen_then: yen,
  projected_yen: yen,
})

/** 見込みの写しに残した合計。数えた商談と受注の行を読まずに、後の実績と比べるために使う。 */
export class TargetSnapshotTotalsValue {
  readonly snapshot_id
  /** 写しを取った時刻。 */
  readonly as_of
  readonly target_revision
  /** 写しの時点の見込み、実績、その合計。 */
  readonly forecast_yen
  readonly actual_yen_then
  readonly projected_yen

  constructor(props: Props) {
    const value = schema.parse(props)

    this.snapshot_id = value.snapshot_id
    this.as_of = value.as_of
    this.target_revision = value.target_revision
    this.forecast_yen = value.forecast_yen
    this.actual_yen_then = value.actual_yen_then
    this.projected_yen = value.projected_yen
    Object.freeze(this)
  }

  /** 写しの時点の見通しと、今の実績を比べる。差が負なら見通しに届いていない。 */
  compareWith(actualYen: number) {
    return {
      snapshot_id: this.snapshot_id,
      as_of: this.as_of,
      target_revision: this.target_revision,
      forecast_yen: this.forecast_yen,
      actual_yen_then: this.actual_yen_then,
      projected_yen: this.projected_yen,
      actual_yen_now: actualYen,
      difference_yen: actualYen - this.projected_yen,
    }
  }
}
