import { z } from "zod"
import { hasUniqueKeys, omitKeys } from "@open-base/core/lib/utils"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const text = (max: number) => z.string().trim().min(1).max(max)

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .refine((values) => hasUniqueKeys(values, (value) => JSON.stringify(value)), "duplicate")

/**
 * 健康の記録の原本。Systemの添付の識別子と内容のハッシュで指す。結果の数値、所見、病名は構造化した項目に持たず、
 * 原本にだけ持つ。
 */
const document = z.strictObject({
  attachment_id: id,
  sha256: z.string().regex(/^[0-9a-f]{64}$/u, "sha256"),
})

/**
 * 医師の意見を聴いた記録（66条の4、66条の8第4項、66条の10第5項）。述べた人は産業医、その他の医師、歯科医師。区分は通常の
 * 勤務でよい、就業を制限する、休業するのどれかを述べたまま残し、基盤は区分を判定しない。意見の文は原本にだけ持つ。
 */
const opinion = z.strictObject({
  heard_on: date,
  given_by: z.enum(["occupational_physician", "physician", "dentist"]),
  category: z.enum(["normal", "restricted", "leave"]),
  document: document.nullable(),
})

/**
 * 事業者が講じると決めた就業上の措置（66条の5、66条の8第5項、66条の10第6項）。就業場所の変更、作業の転換、労働時間の
 * 短縮、深夜業の回数の減少、その他。講じないと決めたときは空の一覧で残す。決めたのは事業者で、基盤は要否を判定しない。
 */
const measure = z.strictObject({
  decided_on: date,
  measures: distinct(
    z.enum(["workplace_change", "task_change", "hours_reduction", "night_work_reduction", "other"]),
    5,
  ),
  reported_to_committee: z.boolean(),
})

/**
 * 面接指導の判断に使った労働時間の状況（66条の8の3）。勤務の記録の識別子と版を持ち、勤務の業務を読まず、時間を写さない。
 * 識別子が勤務の記録を指すかは合成側が勤務の公開操作で確かめる。
 */
const workingTime = z
  .strictObject({
    period_from: date,
    period_to: date,
    record_ids: distinct(id, 62).min(1),
    record_revisions: z.array(z.number().int().positive()).min(1).max(62).optional(),
  })
  .refine((value) => value.period_from <= value.period_to, {
    message: "period reversed",
    path: ["period_to"],
  })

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

/**
 * 健康診断の結果の記録（66条の3、安衛則51条の健康診断個人票）。種類は、雇入れ時、定期、特定業務従事者、有害な業務の特別の
 * 項目、歯科医師による、都道府県労働局長の指示による臨時、事業者の指定しない医師の結果を出した（66条5項ただし書）、
 * 深夜業の労働者が自ら受けた（66条の2）。
 */
const checkup = z.strictObject({
  type: z.literal("checkup"),
  ...recordBase,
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
  /** 結果を証明する書面を事業者に出した日。出して受けた種類だけが持つ。 */
  submitted_on: date.nullable(),
  result_notified_on: date.optional(),
  result: document,
  /** 医師が異常の所見があると診断したか。医師の診断を写すだけで、基盤は所見を判定しない。 */
  abnormal_finding: z.boolean(),
  opinion: opinion.nullable(),
  measure: measure.nullable(),
})

/**
 * 面接指導の結果の記録（66条の8第3項、66条の10第4項、安衛則52条の6、52条の18）。根拠は、長時間の労働（66条の8）、研究開発の
 * 業務（66条の8の2）、高度プロフェッショナル制度（66条の8の4）、ストレスチェックの後の申出（66条の10第3項）。
 */
const interview = z.strictObject({
  type: z.literal("interview"),
  ...recordBase,
  employee_id: z.string().regex(/^\S{1,128}$/),
  basis: z.enum(["long_hours", "research_development", "high_professional", "stress"]),
  requested_on: date.nullable(),
  working_time_notified_on: date.optional(),
  conducted_on: date,
  working_time: workingTime.nullable(),
  result: document,
  opinion: opinion.nullable(),
  measure: measure.nullable(),
})

/**
 * ストレスチェックを実施した記録。個人の結果を持たない。行った人は医師、保健師、研修を修了した歯科医師・看護師・精神保健
 * 福祉士・公認心理師（安衛則52条の10）。集団の分析と、労働基準監督署長への報告（安衛則52条の21）を出した日と参照を持てる。
 */
const stressCheckRound = z
  .strictObject({
    type: z.literal("stress_check_round"),
    ...recordBase,
    conducted_from: date,
    conducted_to: date,
    implementer: z.enum(["physician", "public_health_nurse", "trained_professional"]),
    group_analysis: document.nullable(),
    authority_report: z
      .strictObject({
        submitted_on: date,
        reference: text(200),
      })
      .nullable(),
  })
  .refine((value) => value.conducted_from <= value.conducted_to, {
    message: "period reversed",
    path: ["conducted_to"],
  })

/**
 * 本人の同意を得て受け取った、ストレスチェックの個人の結果（66条の10第2項、安衛則52条の13）。同意は書面か電磁的記録で
 * 得る。同意の記録が無ければ記録できない。既定では事業者の側は個人の結果を持たない。
 */
const stressCheckResult = z.strictObject({
  type: z.literal("stress_check_result"),
  ...recordBase,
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
})

const schema = z.union([checkup, interview, stressCheckRound, stressCheckResult])

type Props = Readonly<z.infer<typeof schema>>

/**
 * 健康の記録の一つの版の内容。どの種類も持つ項目と、種類ごとの項目（`details`）に分ける。種類は最初の版から変えない。
 */
export class HealthRecordValue {
  readonly id
  readonly expected_revision
  readonly recorded_on
  readonly status
  readonly reason
  readonly details

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.recorded_on = value.recorded_on
    this.status = value.status
    this.reason = value.reason
    this.details = omitKeys(value, ["id", "expected_revision", "recorded_on", "status", "reason"])
    Object.freeze(this)
  }
}
