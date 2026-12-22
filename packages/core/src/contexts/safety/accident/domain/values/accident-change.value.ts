import { AccidentReportDue } from "@open-base/core/safety/accident/lib/reporting/accident-report-due"
import { z } from "zod"

export type AccidentReport = z.infer<typeof AccidentChangeValue.accidentReportSchema>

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
    const value = AccidentChangeValue.schema.parse(props)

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

  private static readonly id = z.uuid().lowercase()

  private static readonly revision = z.number().int().min(0).max(2147483646)

  private static readonly date = z.iso.date()

  private static readonly sha256 = z.string().regex(/^[0-9a-f]{64}$/u, "sha256")

  private static readonly text = (max: number) => z.string().trim().min(1).max(max)

  private static readonly document = z.strictObject({
    attachment_id: AccidentChangeValue.id,
    sha256: AccidentChangeValue.sha256,
  })

  /**
   * 労働災害の記録の版。被災した従業員はCompanyの従業員の識別子で指し、最初の版から変えない。発生の日時、場所、状況、結果、
   * 休業の日数を持つ。傷病の名称と部位は構造化した項目に持たず、原本（`document`）にだけ持つ。休業の日数は休業の結果に
   * だけ持ち、決まっていなければ null。取り消した記録は `voided` の版で残し、それより後の版を足さない。
   */
  static readonly schema = z
    .strictObject({
      id: AccidentChangeValue.id,
      expected_revision: AccidentChangeValue.revision,
      employee_id: AccidentChangeValue.id,
      occurred_at: z.iso.datetime({ offset: true }),
      place: AccidentChangeValue.text(500),
      circumstances: AccidentChangeValue.text(5000),
      outcome: z.enum(AccidentReportDue.ACCIDENT_OUTCOMES),
      absence_days: z.number().int().min(1).max(36500).nullable(),
      document: AccidentChangeValue.document.nullable(),
      recorded_on: AccidentChangeValue.date,
      status: z.enum(["recorded", "voided"]),
      reason: AccidentChangeValue.text(1000).nullable(),
    })
    .refine((value) => value.outcome === "absence" || value.absence_days === null, {
      message: "absence days only for absence",
      path: ["absence_days"],
    })

  /** 労働者死傷病報告の区分（安衛則97条）。遅滞なく出す報告（1項）、四半期ごとにまとめて出す報告（2項）。 */
  static readonly ACCIDENT_REPORT_KINDS = ["without_delay", "quarterly"] as const

  /**
   * 労働者死傷病報告を出した記録の版。出した日と、受け付けの番号などの参照を残す。報告そのものは作らず、出さない。
   * 遅滞なく出す報告は一件の災害、四半期の報告は同じ四半期に起きた災害をまとめて指す。
   */
  static readonly accidentReportSchema = z
    .strictObject({
      id: AccidentChangeValue.id,
      expected_revision: AccidentChangeValue.revision,
      kind: z.enum(AccidentChangeValue.ACCIDENT_REPORT_KINDS),
      accident_ids: z
        .array(AccidentChangeValue.id)
        .min(1)
        .max(500)
        .refine((values) => new Set(values).size === values.length, "duplicate"),
      quarter: z
        .strictObject({
          year: z.number().int().min(1972).max(9999),
          quarter: z.number().int().min(1).max(4),
        })
        .nullable(),
      submitted_on: AccidentChangeValue.date,
      reference: AccidentChangeValue.text(200),
      document: AccidentChangeValue.document.nullable(),
      recorded_on: AccidentChangeValue.date,
      status: z.enum(["recorded", "voided"]),
      reason: AccidentChangeValue.text(1000).nullable(),
    })
    .refine((value) => (value.kind === "quarterly") === (value.quarter !== null), {
      message: "quarter only for quarterly",
      path: ["quarter"],
    })
    .refine((value) => value.kind === "quarterly" || value.accident_ids.length === 1, {
      message: "one accident",
      path: ["accident_ids"],
    })
}
