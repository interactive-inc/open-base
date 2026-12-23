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

/** 健康の情報の担当者の指定の一つの版。 */
export const healthDesignationInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  employee_id: id,
  role: z.enum(["occupational_physician", "health_supervisor", "personnel_staff", "other_staff"]),
  /** 受け持つ記録の範囲。 */
  scopes: distinct(z.enum(["checkup", "interview", "stress_check"]), 1, 3),
  status: z.enum(["proposed", "withdrawn", "designated", "released"]),
  acknowledged_on: date.nullable(),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("proposed") }),
    z.strictObject({ type: z.literal("withdrawn") }),
    z.strictObject({
      type: z.literal("designated"),
      application_number: z.number().int().positive().max(2147483647),
    }),
    z.strictObject({ type: z.literal("acknowledged") }),
    z.strictObject({ type: z.literal("released") }),
  ]),
  reason: text(1000),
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
    employee_id: id,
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
    result: document,
    /** 医師が異常の所見があると診断したか。 */
    abnormal_finding: z.boolean(),
    opinion,
    measure,
  }),
  z.strictObject({
    ...recordBase,
    type: z.literal("interview"),
    employee_id: id,
    basis: z.enum(["long_hours", "research_development", "high_professional", "stress"]),
    requested_on: date.nullable(),
    conducted_on: date,
    /** 判断に使った勤務の記録の識別子。時間は写さない。 */
    working_time: z
      .strictObject({ period_from: date, period_to: date, record_ids: distinct(id, 1, 62) })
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
    employee_id: id,
    consent: z.strictObject({
      obtained_on: date,
      method: z.enum(["written", "electronic"]),
      evidence: document,
    }),
    received_on: date,
    result: document,
  }),
])
