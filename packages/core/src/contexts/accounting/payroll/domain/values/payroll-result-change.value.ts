import { hasUniqueKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  kind: "salary" | "bonus" | "other"
  period: { starts_on: string; ends_on: string }
  paid_on: string
  source: { name: string; reference: string | null }
  attendance: {
    work_days_hundredths: number
    work_minutes: number
    overtime_minutes: number
    holiday_minutes: number
    night_minutes: number
  } | null
  earnings: { name: string; amount_yen: number }[]
  deductions: { name: string; amount_yen: number }[]
  employer_costs: { name: string; amount_yen: number }[]
  gross_yen: number
  deductions_yen: number
  net_yen: number
  status: "recorded" | "voided"
  reason: string
}>

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const yen = z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000)
const text = z.string().trim().min(1).max(200)
const minutes = z.number().int().min(0).max(527_040)

/** 項目の名前と額の並び。外の仕組みが返した名前をそのまま写す。減額は負の額で書く。 */
const items = z
  .array(z.strictObject({ name: text, amount_yen: yen }))
  .max(100)
  .refine((values) => hasUniqueKeys(values, (item) => item.name), "duplicate item")

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    employee_id: z.string().regex(/^\S{1,128}$/),
    kind: z.enum(["salary", "bonus", "other"]),
    /** 賃金計算期間。両端を含む。 */
    period: z
      .strictObject({ starts_on: date, ends_on: date })
      .refine((period) => period.starts_on <= period.ends_on, "period order"),
    paid_on: date,
    /** 計算した仕組みの名前と、その中の番号。 */
    source: z.strictObject({ name: text, reference: text.nullable() }),
    /** 賃金台帳に要る労働日数と時間。賞与のように期間の労働と結び付かない支払では null。 */
    attendance: z
      .strictObject({
        /** 半日と時間単位の休暇を表せるように、日数の100倍の整数で持つ。 */
        work_days_hundredths: z.number().int().min(0).max(36_600),
        work_minutes: minutes,
        overtime_minutes: minutes,
        holiday_minutes: minutes,
        night_minutes: minutes,
      })
      .nullable(),
    earnings: items.min(1),
    deductions: items,
    employer_costs: items,
    gross_yen: yen,
    deductions_yen: yen,
    net_yen: yen,
    status: z.enum(["recorded", "voided"]),
    /** この版を足した理由。履歴に並べて読むので、1000字まで。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine((result) => PayrollResultChangeValue.isConsistent(result), "inconsistent payroll result")

/**
 * 給与を計算した外の仕組みから受け取った、一人の一回の支払の結果の一つの版。額は計算し直さず、支給の合計、控除の合計、
 * 差引の支給額が、項目の合計と合うことだけを確かめる。
 */
export class PayrollResultChangeValue {
  readonly id
  readonly expected_revision
  readonly employee_id
  readonly kind
  readonly period
  readonly paid_on
  readonly source
  readonly attendance
  readonly earnings
  readonly deductions
  readonly employer_costs
  readonly gross_yen
  readonly deductions_yen
  readonly net_yen
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.employee_id = value.employee_id
    this.kind = value.kind
    this.period = value.period
    this.paid_on = value.paid_on
    this.source = value.source
    this.attendance = value.attendance
    this.earnings = value.earnings
    this.deductions = value.deductions
    this.employer_costs = value.employer_costs
    this.gross_yen = value.gross_yen
    this.deductions_yen = value.deductions_yen
    this.net_yen = value.net_yen
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: PayrollResultChangeValue) {
    return sameJson(this, other)
  }

  /** 合計が項目と合い、給与には労働日数と時間があるか。 */
  static isConsistent(
    this: void,
    result: Pick<
      Props,
      "kind" | "attendance" | "earnings" | "deductions" | "gross_yen" | "deductions_yen" | "net_yen"
    >,
  ) {
    const total = (values: Props["earnings"]) =>
      values.reduce((sum, item) => sum + item.amount_yen, 0)

    return (
      total(result.earnings) === result.gross_yen &&
      total(result.deductions) === result.deductions_yen &&
      result.gross_yen - result.deductions_yen === result.net_yen &&
      (result.kind !== "salary" || result.attendance !== null)
    )
  }
}
