import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const text = (max: number) => z.string().trim().min(1).max(max)

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, min: number, max: number) =>
  z
    .array(item)
    .min(min)
    .max(max)
    .refine((values) => new Set(values).size === values.length, "duplicate")

/** 原本の添付。検査の数値、所見、病名は原本にだけ書く。 */
const document = z.strictObject({
  attachment_id: id,
  sha256: z.string().regex(/^[0-9a-f]{64}$/u),
})

const recordBase = {
  id,
  expected_revision: revision,
  /** 版を記録する会社の今日。 */
  recorded_on: date,
  status: z.enum(["recorded", "voided"]),
  /** 二つ目からの版の理由。最初の版では null。 */
  reason: text(1000).nullable(),
}

/** 医師が述べた意見。区分は医師が述べたまま書く。 */
const opinion = z
  .strictObject({
    heard_on: date,
    given_by: z.enum(["occupational_physician", "physician", "dentist"]),
    category: z.enum(["normal", "restricted", "leave"]),
    document: document.nullable(),
  })
  .nullable()

/** 事業者が決めた就業上の措置。講じないと決めたときは空の一覧にする。 */
const measure = z
  .strictObject({
    decided_on: date,
    measures: distinct(
      z.enum([
        "workplace_change",
        "task_change",
        "hours_reduction",
        "night_work_reduction",
        "other",
      ]),
      0,
      5,
    ),
    reported_to_committee: z.boolean(),
  })
  .nullable()

/** 健康の記録の一つの版。健康診断、面接指導、ストレスチェックの実施、同意を得て受け取った個人の結果。 */
export const healthRecordInputSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...recordBase,
    type: z.literal("checkup"),
    employee_id: z.string().regex(/^\S{1,128}$/),
    kind: z.enum([
      "hiring",
      "periodic",
      "specific_work",
      "special",
      "dental",
      "instructed",
      "submitted",
      "self_initiated",
    ]),
    examined_on: date,
    submitted_on: date.nullable(),
    result_notified_on: date.optional(),
    result: document,
    /** 医師が異常の所見があると診断したか。 */
    abnormal_finding: z.boolean(),
    opinion,
    measure,
  }),
  z.strictObject({
    ...recordBase,
    type: z.literal("interview"),
    employee_id: z.string().regex(/^\S{1,128}$/),
    basis: z.enum(["long_hours", "research_development", "high_professional", "stress"]),
    requested_on: date.nullable(),
    working_time_notified_on: date.optional(),
    conducted_on: date,
    /** 判断に使った勤務の記録の識別子。時間は写さない。 */
    working_time: z
      .strictObject({
        period_from: date,
        period_to: date,
        record_ids: distinct(id, 1, 62),
        record_revisions: z.array(z.number().int().positive()).min(1).max(62).optional(),
      })
      .refine((value) => value.period_from <= value.period_to, {
        message: "period reversed",
        path: ["period_to"],
      })
      .nullable(),
    result: document,
    opinion,
    measure,
  }),
  z
    .strictObject({
      ...recordBase,
      type: z.literal("stress_check_round"),
      conducted_from: date,
      conducted_to: date,
      implementer: z.enum(["physician", "public_health_nurse", "trained_professional"]),
      group_analysis: document.nullable(),
      authority_report: z.strictObject({ submitted_on: date, reference: text(200) }).nullable(),
    })
    .refine((value) => value.conducted_from <= value.conducted_to, {
      message: "period reversed",
      path: ["conducted_to"],
    }),
  z.strictObject({
    ...recordBase,
    type: z.literal("stress_check_result"),
    round_id: id,
    employee_id: z.string().regex(/^\S{1,128}$/),
    consent: z.strictObject({
      obtained_on: date,
      method: z.enum(["written", "electronic"]),
      evidence: document,
    }),
    received_on: date,
    stress_timeline: z
      .strictObject({
        conducted_at: z.iso.datetime({ offset: true, precision: 3 }),
        result_notified_at: z.iso.datetime({ offset: true, precision: 3 }),
        obtained_at: z.iso.datetime({ offset: true, precision: 3 }),
        received_at: z.iso.datetime({ offset: true, precision: 3 }),
      })
      .optional(),
    result: document,
  }),
])
