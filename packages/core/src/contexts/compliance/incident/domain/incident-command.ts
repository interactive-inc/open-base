import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const instant = z.iso.datetime({ offset: true })
const text = (max: number) => z.string().trim().min(1).max(max)

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/** 事故の種類。漏えい、滅失、毀損、不正なアクセス、誤送信、その他。 */
export const INCIDENT_KINDS = [
  "leak",
  "loss",
  "damage",
  "unauthorized_access",
  "mis_sending",
  "other",
] as const

/** 事故の状態。対応中と終了。終了した事故は再開してから書き足す。 */
export const INCIDENT_STATUSES = ["open", "closed"] as const
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number]

/**
 * 発見者。Systemの主体か、主体を持たない人や外部からの知らせを文字で残す。文字は受け取ったまま残し、名前で
 * 主体に結び付けない。
 */
export const incidentDiscovererSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("principal"), principal_id: id }),
  z.strictObject({ type: z.literal("text"), description: asGiven(500) }),
])
export type IncidentDiscoverer = z.infer<typeof incidentDiscovererSchema>

/**
 * 影響を受けた記録への参照。持ち主の種類（`external/person` のような分類とcontextの名前）、識別子、版だけを持ち、
 * 記録の中身は写さない。
 */
export const incidentRecordReferenceSchema = z.strictObject({
  owner: z.string().regex(/^[a-z][a-z0-9-]{0,49}(?:\/[a-z][a-z0-9-]{0,49})?$/u, "owner kind"),
  id: z.string().min(1).max(200).regex(/^\S+$/u, "no whitespace"),
  revision: z.number().int().positive().max(2147483647),
})
export type IncidentRecordReference = z.infer<typeof incidentRecordReferenceSchema>

/**
 * 報告の対象になりうる事態の区分（施行規則7条各号）。要配慮個人情報、財産的な被害のおそれ、不正の目的のおそれ、
 * 本人の数が1,000人を超えること。利用者が記録した事実で、この基盤は区分に当たるかを判定しない。
 */
export const incidentCategoriesSchema = z.strictObject({
  special_care: z.boolean(),
  financial_damage: z.boolean(),
  unlawful_purpose: z.boolean(),
  over_thousand: z.boolean(),
})
export type IncidentCategories = z.infer<typeof incidentCategoriesSchema>

/** 影響を受けた人数の見込みと、その見込みの根拠。 */
export const incidentAffectedPeopleSchema = z.strictObject({
  estimate: z.number().int().min(0).max(1_000_000_000),
  basis: text(1000),
})

/**
 * 事故の版。発見した日時と発見者は最初の版から変えない。発見した日時は、会社のいずれかの部署が事態を知った時点で、
 * 報告の期限はこの時点から数える。題名と概要には個人データを書かず、影響を受けた記録は参照で持つ。
 */
export const incidentCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  title: text(200),
  summary: text(3000),
  kind: z.enum(INCIDENT_KINDS),
  discovered_at: instant,
  discoverer: incidentDiscovererSchema,
  /** 期限を知らせる担当者の従業員。未定なら null。 */
  assignee_employee_id: id.nullable(),
  affected_records: distinct(incidentRecordReferenceSchema, 200),
  affected_people: incidentAffectedPeopleSchema.nullable(),
  categories: incidentCategoriesSchema,
  status: z.enum(INCIDENT_STATUSES),
  reason: text(3000),
})
export type IncidentCommand = z.infer<typeof incidentCommandSchema>

/**
 * 根拠として指す記録。Systemの監査の記録（`audit_event`）と運用監視の記録（`observability`、要求の識別子など）の
 * 識別子だけを持ち、中身は写さない。
 */
export const incidentEvidenceSchema = z.strictObject({
  type: z.enum(["audit_event", "observability"]),
  id: z.string().min(1).max(200).regex(/^\S+$/u, "no whitespace"),
})
const evidence = distinct(incidentEvidenceSchema, 50)

/** 経過の種類。影響の範囲の調査、封じ込め、復旧、再発防止の措置。 */
export const INCIDENT_ENTRY_KINDS = [
  "investigation",
  "containment",
  "recovery",
  "prevention",
] as const

/**
 * 経過の一件。追記だけで版を足さない。訂正は同じ事故の同じ種類の記録を `corrects_id` で一度だけ指す新しい記録で、
 * 元の記録は残す。
 */
export const incidentEntryCommandSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  incident_id: id,
  kind: z.enum(INCIDENT_ENTRY_KINDS),
  occurred_at: instant,
  body: text(5000),
  evidence,
  corrects_id: id.nullable(),
})
export type IncidentEntryCommand = z.infer<typeof incidentEntryCommandSchema>

/** 報告の要否の判定の結果。報告を要する、要しない。人が判定し、この基盤は判定しない。 */
export const INCIDENT_JUDGMENT_RESULTS = ["reportable", "not_reportable"] as const

/**
 * 報告の要否の判定の版。一つの事故に一つで、版の識別子は事故の識別子。判定に使った事故の版、事実、根拠の記録、
 * 判定した日時、結果を持ち、判定した人は記録した人のアカウントで持つ。後から変える版には理由が要る。
 */
export const incidentJudgmentCommandSchema = z.strictObject({
  incident_id: id,
  expected_revision: revision,
  /** 判定に使った事故の版。保存の時に最新の版でなければ記録しない。 */
  incident_revision: z.number().int().positive().max(2147483647),
  result: z.enum(INCIDENT_JUDGMENT_RESULTS),
  judged_at: instant,
  facts: text(5000),
  evidence,
  /** 判定を変える理由。最初の版は null、二つ目からは必須。 */
  reason: text(3000).nullable(),
})
export type IncidentJudgmentCommand = z.infer<typeof incidentJudgmentCommandSchema>

/**
 * 報告と通知の種類。委員会への速報（`preliminary_report`）と確報（`final_report`）、GDPRの監督機関への通知
 * （`gdpr_notification`）、本人への通知（`person_notice`）、その他。
 */
export const INCIDENT_REPORT_KINDS = [
  "preliminary_report",
  "final_report",
  "gdpr_notification",
  "person_notice",
  "other",
] as const
export type IncidentReportKind = (typeof INCIDENT_REPORT_KINDS)[number]

/** 送った相手。委員会や監督機関、影響を受けた本人、その他。 */
export const INCIDENT_RECIPIENTS = ["regulator", "affected_people", "other"] as const

/**
 * 報告と通知を送った記録。送るのはこの基盤の外で、ここには誰に、いつ、何を送ったかだけを残す。内容はSystemの添付の
 * 識別子と内容のハッシュか、送った本文のハッシュで指し、本文は写さない。訂正は同じ事故の同じ種類の記録を一度だけ
 * 指す新しい記録で、元の記録は残す。
 */
export const incidentReportCommandSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  incident_id: id,
  kind: z.enum(INCIDENT_REPORT_KINDS),
  recipient: z.strictObject({
    type: z.enum(INCIDENT_RECIPIENTS),
    /** 宛先の説明。委員会の窓口、事業所管大臣、通知した方法など。その他の相手では必須。 */
    description: text(500).nullable(),
  }),
  sent_at: instant,
  content: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("attachment"),
      attachment_id: id,
      sha256: z.string().regex(/^[0-9a-f]{64}$/u),
    }),
    z.strictObject({ type: z.literal("text_hash"), sha256: z.string().regex(/^[0-9a-f]{64}$/u) }),
  ]),
  note: text(1000).nullable(),
  corrects_id: id.nullable(),
})
export type IncidentReportCommand = z.infer<typeof incidentReportCommandSchema>

/** 期限の種類。速報、確報、GDPRの通知。 */
export const INCIDENT_DEADLINES = ["preliminary", "final", "gdpr"] as const
export type IncidentDeadlineKind = (typeof INCIDENT_DEADLINES)[number]

/** 担当者に期限を知らせる依頼。 */
export const incidentReminderCommandSchema = z.strictObject({
  deadline: z.enum(INCIDENT_DEADLINES),
})
export type IncidentReminderCommand = z.infer<typeof incidentReminderCommandSchema>
