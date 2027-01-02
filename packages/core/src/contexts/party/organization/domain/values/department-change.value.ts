import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  organization_id: string
  periods: {
    starts_on: string
    ends_on: string | null
    name: string
    parent_id: string | null
  }[]
  ending: { type: "closed" } | { type: "merged"; into_id: string } | null
  reason?: string | undefined
}>

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const name = z.string().trim().min(1).max(200)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

const schema = z
  .strictObject({
    id,
    expected_revision: revision,
    organization_id: id,
    periods: z
      .array(
        z.strictObject({
          starts_on: date,
          ends_on: date.nullable(),
          name,
          parent_id: id.nullable(),
        }),
      )
      .min(1)
      .max(100),
    ending: z
      .discriminatedUnion("type", [
        z.strictObject({ type: z.literal("closed") }),
        z.strictObject({ type: z.literal("merged"), into_id: id }),
      ])
      .nullable(),
    reason,
  })
  .refine(
    (department) => DepartmentChangeValue.isWellFormed(department),
    "invalid department periods",
  )

/**
 * 組織の部署に足す一つの版。期間は開始日を含み終了日を含まず、改称と親の付け替えは新しい期間で表す。終わり方は廃止か
 * 統合で、最後の期間に終了日があるときだけ持つ。
 */
export class DepartmentChangeValue {
  readonly id
  readonly expected_revision
  readonly organization_id
  readonly periods
  readonly ending
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.organization_id = value.organization_id
    this.periods = value.periods
    this.ending = value.ending
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: DepartmentChangeValue) {
    return sameJson(this, other)
  }

  /** 期間が日付の順に隙間なく続き、最後の期間だけが終了日を省け、終わり方が最後の終了日と対応するか。 */
  static isWellFormed(
    this: void,
    department: {
      id: string
      periods: ReadonlyArray<{
        starts_on: string
        ends_on: string | null
        parent_id: string | null
      }>
      ending: Props["ending"]
    },
  ) {
    const last = department.periods.at(-1)

    return (
      last !== undefined &&
      department.periods.every(
        (period, index) =>
          (period.ends_on === null
            ? index === department.periods.length - 1
            : period.starts_on < period.ends_on) &&
          (index === 0 || department.periods[index - 1]!.ends_on === period.starts_on) &&
          period.parent_id !== department.id,
      ) &&
      (department.ending === null) === (last.ends_on === null) &&
      (department.ending?.type !== "merged" || department.ending.into_id !== department.id)
    )
  }
}
