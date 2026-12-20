import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date()
const sha256 = z.string().regex(/^[0-9a-f]{64}$/u, "sha256")
const text = (max: number) => z.string().trim().min(1).max(max)

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/**
 * 健康の記録の原本。Systemの添付の識別子と内容のハッシュで指す。結果の数値、所見、病名は構造化した項目に持たず、
 * 原本にだけ持つ。
 */
export const healthDocumentSchema = z.strictObject({ attachment_id: id, sha256 })
export type HealthDocument = z.infer<typeof healthDocumentSchema>

/**
 * 担当者が受け持つ記録の範囲。健康診断、面接指導、ストレスチェック。指定はこの範囲の記録だけを読み書きさせる。
 */
export const HEALTH_SCOPES = ["checkup", "interview", "stress_check"] as const
export type HealthScope = (typeof HEALTH_SCOPES)[number]

/**
 * 担当者の立場。産業医、衛生管理者、人事の担当者、その他の事務の担当者。立場は記録するだけで、読める範囲は
 * 受け持つ範囲（`scopes`）で決まる。
 */
export const HEALTH_HANDLER_ROLES = [
  "occupational_physician",
  "health_supervisor",
  "personnel_staff",
  "other_staff",
] as const

/**
 * 担当者の指定の変更。案、案の取り下げ、承認を受けた指定、指定された本人による受諾、解除。指定はSystemの申請の
 * 番号で、案を書いた人が申請し別の人が承認したことを確かめる。解除は読める人を減らすだけなので承認を求めない。
 */
export const healthDesignationChangeSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("proposed") }),
  z.strictObject({ type: z.literal("withdrawn") }),
  z.strictObject({
    type: z.literal("designated"),
    application_number: z.number().int().positive().max(2147483647),
  }),
  z.strictObject({ type: z.literal("acknowledged") }),
  z.strictObject({ type: z.literal("released") }),
])
export type HealthDesignationChange = z.infer<typeof healthDesignationChangeSchema>

export const HEALTH_DESIGNATION_STATUSES = [
  "proposed",
  "withdrawn",
  "designated",
  "released",
] as const
export type HealthDesignationStatus = (typeof HEALTH_DESIGNATION_STATUSES)[number]

/**
 * 健康の情報の担当者の指定の版。指定する従業員、立場、受け持つ範囲は最初の版から変えない。受諾した日は指定された
 * 本人が受諾した版で決まり、その後の版でも変えない。
 */
export const healthDesignationSchema = z.strictObject({
  id,
  expected_revision: revision,
  employee_id: id,
  role: z.enum(HEALTH_HANDLER_ROLES),
  scopes: distinct(z.enum(HEALTH_SCOPES), HEALTH_SCOPES.length).min(1),
  status: z.enum(HEALTH_DESIGNATION_STATUSES),
  acknowledged_on: date.nullable(),
  change: healthDesignationChangeSchema,
  reason: text(1000),
})
export type HealthDesignation = z.infer<typeof healthDesignationSchema>

/**
 * 健康診断の種類。雇入れ時、定期、特定業務従事者、有害な業務の特別の項目、歯科医師による、都道府県労働局長の指示による
 * 臨時、事業者の指定しない医師の結果を出した（66条5項ただし書）、深夜業の労働者が自ら受けた（66条の2）。
 */
export const HEALTH_CHECKUP_KINDS = [
  "hiring",
  "periodic",
  "specific_work",
  "special",
  "dental",
  "instructed",
  "submitted",
  "self_initiated",
] as const
export type HealthCheckupKind = (typeof HEALTH_CHECKUP_KINDS)[number]

/** 結果を証明する書面を出して受けた種類。意見を聴く期限は書面を出した日から数える。 */
export const SUBMITTED_CHECKUP_KINDS: ReadonlyArray<HealthCheckupKind> = [
  "submitted",
  "self_initiated",
]

/**
 * 医師の意見の区分。通常の勤務でよい、就業を制限する、休業する。医師が述べた区分をそのまま残し、基盤は区分を
 * 判定しない。意見の文は原本にだけ持つ。
 */
export const HEALTH_OPINION_CATEGORIES = ["normal", "restricted", "leave"] as const

/** 意見を述べた人。産業医、その他の医師、歯科医師。 */
export const HEALTH_OPINION_GIVERS = ["occupational_physician", "physician", "dentist"] as const

/** 医師の意見を聴いた記録（66条の4、66条の8第4項、66条の10第5項）。 */
export const healthOpinionSchema = z.strictObject({
  heard_on: date,
  given_by: z.enum(HEALTH_OPINION_GIVERS),
  category: z.enum(HEALTH_OPINION_CATEGORIES),
  document: healthDocumentSchema.nullable(),
})
export type HealthOpinion = z.infer<typeof healthOpinionSchema>

/**
 * 事業者が講じると決めた就業上の措置（66条の5、66条の8第5項、66条の10第6項）。就業場所の変更、作業の転換、労働時間の
 * 短縮、深夜業の回数の減少、その他。講じないと決めたときは空の一覧で残す。決めたのは事業者で、基盤は要否を判定しない。
 */
export const HEALTH_MEASURES = [
  "workplace_change",
  "task_change",
  "hours_reduction",
  "night_work_reduction",
  "other",
] as const

export const healthMeasureSchema = z.strictObject({
  decided_on: date,
  measures: distinct(z.enum(HEALTH_MEASURES), HEALTH_MEASURES.length),
  reported_to_committee: z.boolean(),
})
export type HealthMeasure = z.infer<typeof healthMeasureSchema>

/**
 * 面接指導の根拠。長時間の労働（66条の8）、研究開発の業務（66条の8の2）、高度プロフェッショナル制度（66条の8の4）、
 * ストレスチェックの後の申出（66条の10第3項）。
 */
export const HEALTH_INTERVIEW_BASES = [
  "long_hours",
  "research_development",
  "high_professional",
  "stress",
] as const
export type HealthInterviewBasis = (typeof HEALTH_INTERVIEW_BASES)[number]

/** 労働者の申出で行う根拠。申出の日を求める。 */
export const REQUESTED_INTERVIEW_BASES: ReadonlyArray<HealthInterviewBasis> = [
  "long_hours",
  "stress",
]

/** 労働時間の状況の参照を求める根拠。高度プロフェッショナル制度は健康管理時間で、勤務の記録を参照しない。 */
export const WORKING_TIME_INTERVIEW_BASES: ReadonlyArray<HealthInterviewBasis> = [
  "long_hours",
  "research_development",
]

/**
 * 面接指導の判断に使った労働時間の状況（66条の8の3）。勤務の記録の識別子だけを持ち、勤務の業務を読まず、時間を写さない。
 * 識別子が勤務の記録を指すかは合成側が勤務の公開操作で確かめる。
 */
export const healthWorkingTimeSchema = z
  .strictObject({
    period_from: date,
    period_to: date,
    record_ids: distinct(id, 62).min(1),
  })
  .refine((value) => value.period_from <= value.period_to, {
    message: "period reversed",
    path: ["period_to"],
  })

/** ストレスチェックを行った人の区分（安衛則52条の10）。医師、保健師、研修を修了した歯科医師・看護師・精神保健福祉士・公認心理師。 */
export const STRESS_CHECK_IMPLEMENTERS = [
  "physician",
  "public_health_nurse",
  "trained_professional",
] as const

/** 本人の同意を得た方法（安衛則52条の13第1項）。書面か電磁的記録。 */
export const STRESS_CHECK_CONSENT_METHODS = ["written", "electronic"] as const

const recordBase = {
  id,
  expected_revision: revision,
  /** 版を記録した会社の暦日。サーバーが今日を入れる。保存の期限はこの日から数える。 */
  recorded_on: date,
  /** 取り消した記録は `voided` の版で残し、それより後の版を足さない。 */
  status: z.enum(["recorded", "voided"]),
  /** 二つ目からの版の理由。 */
  reason: text(1000).nullable(),
}

/** 健康診断の結果の記録（66条の3、安衛則51条の健康診断個人票）。 */
export const healthCheckupSchema = z.strictObject({
  type: z.literal("checkup"),
  ...recordBase,
  employee_id: id,
  kind: z.enum(HEALTH_CHECKUP_KINDS),
  examined_on: date,
  /** 結果を証明する書面を事業者に出した日。出して受けた種類だけが持つ。 */
  submitted_on: date.nullable(),
  result: healthDocumentSchema,
  /** 医師が異常の所見があると診断したか。医師の診断を写すだけで、基盤は所見を判定しない。 */
  abnormal_finding: z.boolean(),
  opinion: healthOpinionSchema.nullable(),
  measure: healthMeasureSchema.nullable(),
})

/** 面接指導の結果の記録（66条の8第3項、66条の10第4項、安衛則52条の6、52条の18）。 */
export const healthInterviewSchema = z.strictObject({
  type: z.literal("interview"),
  ...recordBase,
  employee_id: id,
  basis: z.enum(HEALTH_INTERVIEW_BASES),
  requested_on: date.nullable(),
  conducted_on: date,
  working_time: healthWorkingTimeSchema.nullable(),
  result: healthDocumentSchema,
  opinion: healthOpinionSchema.nullable(),
  measure: healthMeasureSchema.nullable(),
})

/**
 * ストレスチェックを実施した記録。個人の結果を持たない。集団の分析と、労働基準監督署長への報告（安衛則52条の21）を
 * 出した日と参照を持てる。
 */
export const stressCheckRoundSchema = z
  .strictObject({
    type: z.literal("stress_check_round"),
    ...recordBase,
    conducted_from: date,
    conducted_to: date,
    implementer: z.enum(STRESS_CHECK_IMPLEMENTERS),
    group_analysis: healthDocumentSchema.nullable(),
    authority_report: z.strictObject({ submitted_on: date, reference: text(200) }).nullable(),
  })
  .refine((value) => value.conducted_from <= value.conducted_to, {
    message: "period reversed",
    path: ["conducted_to"],
  })

/**
 * 本人の同意を得て受け取った、ストレスチェックの個人の結果（66条の10第2項、安衛則52条の13）。同意の記録が無ければ
 * 記録できない。既定では事業者の側は個人の結果を持たない。
 */
export const stressCheckResultSchema = z.strictObject({
  type: z.literal("stress_check_result"),
  ...recordBase,
  round_id: id,
  employee_id: id,
  consent: z.strictObject({
    obtained_on: date,
    method: z.enum(STRESS_CHECK_CONSENT_METHODS),
    evidence: healthDocumentSchema,
  }),
  received_on: date,
  result: healthDocumentSchema,
})

/** 健康の記録の版。種類は最初の版から変えない。 */
export const healthRecordSchema = z.union([
  healthCheckupSchema,
  healthInterviewSchema,
  stressCheckRoundSchema,
  stressCheckResultSchema,
])
export type HealthRecord = z.infer<typeof healthRecordSchema>
export type HealthRecordType = HealthRecord["type"]
export type HealthCheckup = z.infer<typeof healthCheckupSchema>
export type HealthInterview = z.infer<typeof healthInterviewSchema>
export type StressCheckRound = z.infer<typeof stressCheckRoundSchema>
export type StressCheckResult = z.infer<typeof stressCheckResultSchema>

/** 記録の種類ごとの、受け持つ範囲。 */
export const HEALTH_RECORD_SCOPES: Readonly<Record<HealthRecordType, HealthScope>> = {
  checkup: "checkup",
  interview: "interview",
  stress_check_round: "stress_check",
  stress_check_result: "stress_check",
}

/** 消去の引き渡しの依頼。個人情報の請求の対応の記録の識別子を根拠に持つ。 */
export const healthErasureCommandSchema = z.strictObject({
  employee_id: id,
  privacy_action_id: id,
})
export type HealthErasureCommand = z.infer<typeof healthErasureCommandSchema>
