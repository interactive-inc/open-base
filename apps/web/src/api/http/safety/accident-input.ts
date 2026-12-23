import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const text = (max: number) => z.string().trim().min(1).max(max)

/** 二つ目からの版の理由。最初の版では null。 */
const reason = text(1000).nullable()

/** 原本の添付。傷病の名称と部位は原本にだけ書く。 */
const document = z
  .strictObject({ attachment_id: id, sha256: z.string().regex(/^[0-9a-f]{64}$/u) })
  .nullable()

/** 労働災害の記録の一つの版。 */
export const accidentInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    employee_id: id,
    occurred_at: z.iso.datetime({ offset: true }),
    place: text(500),
    circumstances: text(5000),
    outcome: z.enum(["death", "absence", "no_absence"]),
    /** 休業の日数。休業のときだけ書き、決まっていなければ null。 */
    absence_days: z.number().int().min(1).max(36500).nullable(),
    document,
    /** 版を記録する会社の今日。 */
    recorded_on: z.iso.date(),
    status: z.enum(["recorded", "voided"]),
    reason,
  })
  .refine((value) => value.outcome === "absence" || value.absence_days === null, {
    message: "absence days only for absence",
    path: ["absence_days"],
  })

/** 労働者死傷病報告を出した記録の一つの版。遅滞なく出す報告は一件、四半期の報告は同じ四半期の災害を指す。 */
export const accidentReportInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    kind: z.enum(["without_delay", "quarterly"]),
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
    submitted_on: z.iso.date(),
    /** 受け付けの番号などの参照。 */
    reference: text(200),
    document,
    /** 版を記録する会社の今日。 */
    recorded_on: z.iso.date(),
    status: z.enum(["recorded", "voided"]),
    reason,
  })
  .refine((value) => (value.kind === "quarterly") === (value.quarter !== null), {
    message: "quarter only for quarterly",
    path: ["quarter"],
  })
  .refine((value) => value.kind === "quarterly" || value.accident_ids.length === 1, {
    message: "one accident",
    path: ["accident_ids"],
  })
