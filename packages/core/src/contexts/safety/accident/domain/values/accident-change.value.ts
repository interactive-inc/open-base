import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  occurred_at: string
  place: string
  circumstances: string
  outcome: "death" | "absence" | "no_absence"
  absence_days: number | null
  document: { attachment_id: string; sha256: string } | null
  recorded_on: string
  status: "voided" | "recorded"
  reason: string | null
}>

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const sha256 = z.string().regex(/^[0-9a-f]{64}$/u, "sha256")

const text = (max: number) => z.string().trim().min(1).max(max)

const document = z.strictObject({
  attachment_id: id,
  sha256,
})

/** 労働災害の結果。死亡、休業、休業なし。事業者が記録した結果で、労働災害に当たるかは判定しない。 */
const ACCIDENT_OUTCOMES = ["death", "absence", "no_absence"] as const

const schema = z
  .strictObject({
    id,
    expected_revision: revision,
    employee_id: z.string().regex(/^\S{1,128}$/),
    occurred_at: z.iso.datetime({ offset: true }),
    place: text(500),
    circumstances: text(5000),
    outcome: z.enum(ACCIDENT_OUTCOMES),
    absence_days: z.number().int().min(1).max(36500).nullable(),
    document: document.nullable(),
    recorded_on: date,
    status: z.enum(["recorded", "voided"]),
    reason: text(1000).nullable(),
  })
  .refine((value) => value.outcome === "absence" || value.absence_days === null, {
    message: "absence days only for absence",
    path: ["absence_days"],
  })

/**
 * 労働災害の記録の版。被災した従業員はCompanyの従業員の識別子で指し、最初の版から変えない。発生の日時、場所、状況、結果、
 * 休業の日数を持つ。傷病の名称と部位は構造化した項目に持たず、原本（`document`）にだけ持つ。休業の日数は休業の結果に
 * だけ持ち、決まっていなければ null。取り消した記録は `voided` の版で残し、それより後の版を足さない。
 */
export class AccidentChangeValue {
  readonly id
  readonly expected_revision
  readonly employee_id
  readonly occurred_at
  readonly place
  readonly circumstances
  readonly outcome
  readonly absence_days
  readonly document
  readonly recorded_on
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.employee_id = value.employee_id
    this.occurred_at = value.occurred_at
    this.place = value.place
    this.circumstances = value.circumstances
    this.outcome = value.outcome
    this.absence_days = value.absence_days
    this.document = value.document
    this.recorded_on = value.recorded_on
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }
}
