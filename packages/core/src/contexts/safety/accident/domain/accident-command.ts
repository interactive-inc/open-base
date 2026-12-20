import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date()
const sha256 = z.string().regex(/^[0-9a-f]{64}$/u, "sha256")
const text = (max: number) => z.string().trim().min(1).max(max)
const document = z.strictObject({ attachment_id: id, sha256 })

/** 労働災害の結果。死亡、休業、休業なし。事業者が記録した結果で、労働災害に当たるかは判定しない。 */
export const ACCIDENT_OUTCOMES = ["death", "absence", "no_absence"] as const
export type AccidentOutcome = (typeof ACCIDENT_OUTCOMES)[number]

/**
 * 労働災害の記録の版。被災した従業員はCompanyの従業員の識別子で指し、最初の版から変えない。発生の日時、場所、状況、結果、
 * 休業の日数を持つ。傷病の名称と部位は構造化した項目に持たず、原本（`document`）にだけ持つ。休業の日数は休業の結果に
 * だけ持ち、決まっていなければ null。取り消した記録は `voided` の版で残し、それより後の版を足さない。
 */
export const accidentSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    employee_id: id,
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
export type Accident = z.infer<typeof accidentSchema>

/** 労働者死傷病報告の区分（安衛則97条）。遅滞なく出す報告（1項）、四半期ごとにまとめて出す報告（2項）。 */
export const ACCIDENT_REPORT_KINDS = ["without_delay", "quarterly"] as const

/**
 * 労働者死傷病報告を出した記録の版。出した日と、受け付けの番号などの参照を残す。報告そのものは作らず、出さない。
 * 遅滞なく出す報告は一件の災害、四半期の報告は同じ四半期に起きた災害をまとめて指す。
 */
export const accidentReportSchema = z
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
export type AccidentReport = z.infer<typeof accidentReportSchema>
