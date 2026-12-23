import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "without_delay" | "quarterly"
  accident_ids: string[]
  quarter: { year: number; quarter: number } | null
  submitted_on: string
  reference: string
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

/** 労働者死傷病報告の区分（安衛則97条）。遅滞なく出す報告（1項）、四半期ごとにまとめて出す報告（2項）。 */
const ACCIDENT_REPORT_KINDS = ["without_delay", "quarterly"] as const

const schema = z
  .strictObject({
    id,
    expected_revision: revision,
    kind: z.enum(ACCIDENT_REPORT_KINDS),
    accident_ids: z
      .array(id)
      .min(1)
      .max(500)
      .refine((values) => new Set(values).size === values.length, "duplicate"),
    quarter: z
      .strictObject({
        year: z.number().int().min(1972).max(9999),
        quarter: z.number().int().min(1).max(4),
      })
      .nullable(),
    submitted_on: date,
    reference: text(200),
    document: document.nullable(),
    recorded_on: date,
    status: z.enum(["recorded", "voided"]),
    reason: text(1000).nullable(),
  })
  .refine((value) => (value.kind === "quarterly") === (value.quarter !== null), {
    message: "quarter only for quarterly",
    path: ["quarter"],
  })
  .refine((value) => value.kind === "quarterly" || value.accident_ids.length === 1, {
    message: "one accident",
    path: ["accident_ids"],
  })

/**
 * 労働者死傷病報告を出した記録の版。出した日と、受け付けの番号などの参照を残す。報告そのものは作らず、出さない。
 * 遅滞なく出す報告は一件の災害、四半期の報告は同じ四半期に起きた災害をまとめて指す。
 */
export class AccidentReportChangeValue {
  readonly id
  readonly expected_revision
  readonly kind
  readonly accident_ids
  readonly quarter
  readonly submitted_on
  readonly reference
  readonly document
  readonly recorded_on
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.kind = value.kind
    this.accident_ids = value.accident_ids
    this.quarter = value.quarter
    this.submitted_on = value.submitted_on
    this.reference = value.reference
    this.document = value.document
    this.recorded_on = value.recorded_on
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }
}
