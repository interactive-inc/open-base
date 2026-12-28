import { ShiftDurationValue } from "@open-base/core/attendance/shift/domain/values/shift-duration.value"
import { z } from "zod"

type Props = Readonly<{
  starts_at: string
  ends_at: string
  breaks: { start: string; end: string }[]
}>

/** 終わった勤務の始まり、終わり、休憩。実働はここから計算する。 */
export class ShiftTimelineValue {
  /** 日時。会社の時間帯の日付にしても、年が4桁に収まる範囲に限る。 */
  private static readonly instant = z.iso
    .datetime({ precision: 3 })
    .refine((value) => value >= "1900-01-01" && value < "9999-12-31", "date out of range")

  private static readonly schema = z.strictObject({
    starts_at: ShiftTimelineValue.instant,
    ends_at: ShiftTimelineValue.instant,
    breaks: z.array(
      z.strictObject({ start: ShiftTimelineValue.instant, end: ShiftTimelineValue.instant }),
    ),
  })

  readonly starts_at
  readonly ends_at
  readonly breaks

  constructor(props: Props) {
    const fields = ShiftTimelineValue.schema.parse(props)

    this.starts_at = fields.starts_at
    this.ends_at = fields.ends_at
    this.breaks = fields.breaks

    for (const item of this.breaks) {
      Object.freeze(item)
    }

    Object.freeze(this.breaks)
    Object.freeze(this)
  }

  /** 休憩を引いた実働のミリ秒。休憩が重なるか期間から出るか、実働が残らなければ null。 */
  get workedMs() {
    if (this.starts_at >= this.ends_at) {
      return null
    }

    let cursor = this.starts_at
    let breakMs = 0

    for (const pause of this.breaks) {
      if (pause.start < cursor || pause.end <= pause.start || pause.end > this.ends_at) {
        return null
      }

      breakMs += Date.parse(pause.end) - Date.parse(pause.start)
      cursor = pause.end
    }

    return new ShiftDurationValue({
      elapsedMs: Date.parse(this.ends_at) - Date.parse(this.starts_at),
      breakMs,
    }).workedMs
  }
}
