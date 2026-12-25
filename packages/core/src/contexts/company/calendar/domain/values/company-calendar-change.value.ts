import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  year: number
  closed_weekdays: ReadonlyArray<number>
  days: ReadonlyArray<Readonly<{ date: string; kind: "closed" | "open"; name: string }>>
  reason?: string | undefined
}>

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 西暦の年。日付を4桁の年で書くので、1から9999まで。 */
    year: z.number().int().min(1).max(9999),
    /** 毎週閉じる曜日。0が日曜、6が土曜。 */
    closed_weekdays: z.array(z.number().int().min(0).max(6)).readonly(),
    /** 曜日の決まりより先に見る日。閉じる曜日に重なる休業日も、名前を残すためにそのまま書ける。 */
    days: z
      .array(
        z.strictObject({
          date: z.iso.date(),
          kind: z.enum(["closed", "open"]),
          /** 日の名前。暦の一行に並べて読むため、200字までにする。 */
          name: z.string().trim().min(1).max(200),
        }),
      )
      .readonly(),
    /** 理由。省ける。版の履歴に並べて読むため、1000字までにする。 */
    reason: z.string().trim().min(1).max(1000).optional(),
  })
  .refine((calendar) => CompanyCalendarChangeValue.isConsistent(calendar), "inconsistent calendar")

/** 会社の一つの年の暦の、一つの版。毎週閉じる曜日と、それと違う日を持つ。 */
export class CompanyCalendarChangeValue {
  readonly id
  readonly expected_revision
  readonly year
  readonly closed_weekdays
  readonly days
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.year = value.year
    this.closed_weekdays = value.closed_weekdays
    this.days = value.days
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: CompanyCalendarChangeValue) {
    return sameJson(this, other)
  }

  /** 曜日にも日付にも重なりが無く、どの日もこの暦の年の中にあるか。 */
  static isConsistent(
    this: void,
    calendar: Pick<Props, "year" | "closed_weekdays" | "days">,
  ): boolean {
    return (
      new Set(calendar.closed_weekdays).size === calendar.closed_weekdays.length &&
      new Set(calendar.days.map((day) => day.date)).size === calendar.days.length &&
      calendar.days.every((day) => Number(day.date.slice(0, 4)) === calendar.year)
    )
  }

  /** この年の日のうち、`from` から `to` まで（両端を含む）で会社が開いている日を、早い順に返す。 */
  openDatesBetween(from: string, to: string): ReadonlyArray<string> {
    const kinds = new Map(this.days.map((day) => [day.date, day.kind]))
    const dates: string[] = []
    const day = new Date(`${String(this.year).padStart(4, "0")}-01-01T00:00:00Z`)

    while (day.getUTCFullYear() === this.year) {
      const date = day.toISOString().slice(0, 10)

      const kind =
        kinds.get(date) ?? (this.closed_weekdays.includes(day.getUTCDay()) ? "closed" : "open")

      if (kind === "open" && date >= from && date <= to) {
        dates.push(date)
      }

      day.setUTCDate(day.getUTCDate() + 1)
    }

    return dates
  }
}
