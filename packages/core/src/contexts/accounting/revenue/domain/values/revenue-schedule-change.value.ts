import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Status = "planned" | "recorded"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  basis:
    | { type: "order"; id: string; line_number: number }
    | { type: "project" | "contract"; id: string }
    | null
  counterparty: { id: string; revision: number; name: string }
  currency: string
  price_basis: "exclusive" | "inclusive"
  total_minor: number
  lines: { month: string; amount_minor: number; status: Status; recorded_on: string | null }[]
  change: { type: "planned" | "revised" | "recorded" | "reopened" }
  reason: string
}>

const id = z.uuid().lowercase()
/** 一覧に一行で出すので、200字まで。 */
const text = z.string().trim().min(1).max(200)

const schema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    basis: z
      .discriminatedUnion("type", [
        z.strictObject({ type: z.literal("order"), id, line_number: z.number().int().min(1) }),
        z.strictObject({ type: z.enum(["project", "contract"]), id }),
      ])
      .nullable(),
    counterparty: z.strictObject({
      id,
      revision: z.number().int().min(1).max(2147483647),
      name: text,
    }),
    currency: z.string().regex(/^[A-Z]{3}$/),
    price_basis: z.enum(["exclusive", "inclusive"]),
    /** 0 は、売上にしないことになった取引を表す。 */
    total_minor: z.number().int().nonnegative(),
    lines: z.array(
      z.strictObject({
        month: z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/),
        /** 負の額は、計上した月の額を、後の月で減らすときに使う。 */
        amount_minor: z.number().int(),
        status: z.enum(["planned", "recorded"]),
        recorded_on: z.iso.date().nullable(),
      }),
    ),
    change: z.strictObject({ type: z.enum(["planned", "revised", "recorded", "reopened"]) }),
    /** この版を足した理由。履歴に並べて読むので、1000字まで。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(
    (schedule) => RevenueScheduleChangeValue.isConsistent(schedule),
    "inconsistent revenue schedule",
  )

/**
 * 売上の計上の一つの版。一つの取引の売上を、月ごとの行（`lines`）で持つ。額は通貨の最小の単位で、税抜か税込かは
 * `price_basis` で決まる。`basis` は元の受注の明細、案件、契約で、無ければ null。行は、予定（planned）か計上済み（recorded）の
 * どちらかで、計上済みの月だけが、計上した日（`recorded_on`）を持つ。
 */
export class RevenueScheduleChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly basis
  readonly counterparty
  readonly currency
  readonly price_basis
  readonly total_minor
  readonly lines
  readonly change
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.basis = value.basis
    this.counterparty = value.counterparty
    this.currency = value.currency
    this.price_basis = value.price_basis
    this.total_minor = value.total_minor
    this.lines = value.lines.toSorted((left, right) => left.month.localeCompare(right.month))
    this.change = value.change
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 予定と計上済みの月の合計。安全な整数を超えることがあるので bigint で返す。 */
  get scheduledTotal() {
    return RevenueScheduleChangeValue.totalOf(this.lines)
  }

  /** 計上済みの月と、その額の通貨と税の扱い。計上済みの月が無ければ null。 */
  get recorded() {
    const lines = this.lines.filter((line) => line.status === "recorded")

    return lines.length === 0
      ? null
      : { currency: this.currency, price_basis: this.price_basis, lines }
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: RevenueScheduleChangeValue) {
    return sameJson(this, other)
  }

  /** 元の記録と相手が前の版と同じか。相手の名前と版は、後の版で新しいものに替えられる。 */
  hasSameOrigin(previous: RevenueScheduleChangeValue) {
    return this.counterparty.id === previous.counterparty.id && sameJson(this.basis, previous.basis)
  }

  /** 相手の名前と版まで前の版と同じか。 */
  hasSameCounterparty(previous: RevenueScheduleChangeValue) {
    return sameJson(this.counterparty, previous.counterparty)
  }

  /** 前の版との違いが、いくつかの月を `from` から `to` に進めたことだけか。 */
  isMoveOf(previous: RevenueScheduleChangeValue, from: Status, to: Status) {
    return (
      sameJson(this.content, previous.content) &&
      !sameJson(this.lines, previous.lines) &&
      this.lines.every((line, index) => {
        const before = previous.lines[index]

        return sameJson(line, before) || (before?.status === from && line.status === to)
      })
    )
  }

  /** 計上した日が、渡した日より後の月があるか。 */
  isRecordedAfter(day: string) {
    return this.lines.some((line) => line.recorded_on !== null && line.recorded_on > day)
  }

  /**
   * 月が重ならず、計上済みの月だけが計上した日を必ず持ち、その日が月の初日より前でないか。返す額は受け取った額を超えないので、
   * 合計は負にならない。
   */
  static isConsistent(this: void, schedule: Pick<Props, "lines">) {
    return (
      new Set(schedule.lines.map((line) => line.month)).size === schedule.lines.length &&
      schedule.lines.every(
        (line) =>
          (line.status === "recorded") === (line.recorded_on !== null) &&
          // 日は月の文字列に続くので、同じ月の日は、月の文字列より後に並ぶ。
          (line.recorded_on === null || line.recorded_on > line.month),
      ) &&
      RevenueScheduleChangeValue.totalOf(schedule.lines) >= 0n
    )
  }

  private static totalOf(lines: Props["lines"]) {
    return lines.reduce((sum, line) => sum + BigInt(line.amount_minor), 0n)
  }

  /** 計上したかどうかを除いた内容。 */
  private get content() {
    return {
      ...omitKeys(this, ["expected_revision", "lines", "change", "reason"]),
      lines: this.lines.map((line) => omitKeys(line, ["status", "recorded_on"])),
    }
  }
}
