import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date()
const sha256 = z.string().regex(/^[0-9a-f]{64}$/u, "sha256")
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

/**
 * 通報と相談の種類。公益通報、パワーハラスメント、セクシュアルハラスメント、妊娠・出産・育児休業などに関する
 * ハラスメント、カスタマーハラスメント、その他。通報者が選んだ種類で、公益通報に当たるかは判定しない。
 */
export const WHISTLEBLOWING_KINDS = [
  "public_interest",
  "power_harassment",
  "sexual_harassment",
  "maternity_harassment",
  "customer_harassment",
  "other",
] as const
export type WhistleblowingKind = (typeof WHISTLEBLOWING_KINDS)[number]

/**
 * 通報者が申し出た立場。従業員、退職した人、役員、業務を受託する人（フリーランス）、受託していた人、その他。
 * 申し出のまま残し、Companyの名簿と照合しない。
 */
export const WHISTLEBLOWING_RELATIONSHIPS = [
  "employee",
  "former_employee",
  "officer",
  "freelancer",
  "former_freelancer",
  "other",
] as const

/**
 * 通報者を名乗るかどうか。匿名ならこの区分のほかに通報者を指す値を持たない。記名なら通報者が書いた名前と連絡先を
 * 受け取ったまま残し、アカウントや従業員と結び付けない。
 */
export const whistleblowingIdentitySchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("anonymous") }),
  z.strictObject({ type: z.literal("named"), name: asGiven(200), contact: asGiven(500) }),
])

/**
 * 受け付ける通報と相談。識別子と受け付けた日はサーバーが決め、送った人のアカウント、主体、セッション、IPアドレスは
 * 受け取らず残さない。人事の発令との関係は発令の識別子だけを持ち、発令の中身を写さない。
 */
export const whistleblowingSubmissionSchema = z.strictObject({
  kind: z.enum(WHISTLEBLOWING_KINDS),
  identity: whistleblowingIdentitySchema,
  relationship: z.enum(WHISTLEBLOWING_RELATIONSHIPS).nullable(),
  subject: text(200),
  body: asGiven(10000),
  personnel_action_ids: distinct(id, 10),
  /** 要配慮個人情報を含めて送ることへの通報者の同意。同意の有無を残すだけで、法令上の要否は判定しない。 */
  sensitive_information_consent: z.boolean(),
})
export type WhistleblowingSubmission = z.infer<typeof whistleblowingSubmissionSchema>

/** 確認の番号の文字列。形を確かめるのは値の側で、ここでは長さだけを見る。 */
export const followUpCodeInputSchema = z.string().min(1).max(100)

/**
 * 確認の番号での確認と追加の情報。本文か発令の識別子のどちらかがあれば追加の情報を残し、どちらも無ければ
 * 状態と通知を読むだけにする。
 */
export const whistleblowingFollowUpSchema = z.strictObject({
  code: followUpCodeInputSchema,
  message: asGiven(5000).nullable(),
  personnel_action_ids: distinct(id, 10),
})
export type WhistleblowingFollowUp = z.infer<typeof whistleblowingFollowUpSchema>

/** 通報者から見える状態。受付、調査中、終了。 */
export const WHISTLEBLOWING_STATUSES = ["received", "investigating", "closed"] as const
export type WhistleblowingStatus = (typeof WHISTLEBLOWING_STATUSES)[number]

/**
 * 終えた事情。是正した、違反が見つからなかった、調査しなかった、その他。担当者が決めたことを記録し、
 * 調査の結論や違反の有無を判定しない。
 */
export const WHISTLEBLOWING_OUTCOMES = [
  "corrected",
  "no_violation_found",
  "not_investigated",
  "other",
] as const

/**
 * 担当者が足す通報の版。記録の識別子は通報の識別子。受け付けた直後は版が無く状態は受付で、版は調査中か終了を
 * 記録する。終了には終えた事情が要り、それ以外では持たない。どの版にも理由が要る。
 */
export const whistleblowingReportRevisionSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    status: z.enum(["investigating", "closed"]),
    outcome: z.enum(WHISTLEBLOWING_OUTCOMES).nullable(),
    reason: text(3000),
  })
  .refine((value) => (value.status === "closed") === (value.outcome !== null), {
    message: "outcome only when closed",
    path: ["outcome"],
  })
export type WhistleblowingReportRevision = z.infer<typeof whistleblowingReportRevisionSchema>

/**
 * 担当者が追記する記録の種類。調査の経過、是正の措置、通報者への通知。通報者への通知だけが確認の番号で通報者に
 * 見え、それ以外は担当者だけが読む。
 */
export const WHISTLEBLOWING_ENTRY_KINDS = [
  "investigation",
  "corrective_measure",
  "reporter_notice",
] as const

/** 担当者の記録の一件。追記だけで、訂正は同じ通報の同じ種類の記録を一度だけ指す新しい記録。 */
export const whistleblowingEntrySchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  report_id: id,
  kind: z.enum(WHISTLEBLOWING_ENTRY_KINDS),
  occurred_on: date,
  body: asGiven(10000),
  corrects_id: id.nullable(),
})
export type WhistleblowingEntry = z.infer<typeof whistleblowingEntrySchema>

/**
 * 担当者の指定の変更。案、案の取り下げ、承認を受けた指定、指定された本人による受諾、解除の案、解除の案の取り下げ、
 * 承認を受けた解除。指定と解除はSystemの申請の番号で、案を書いた人が申請し別の人が承認したことを確かめる。
 */
export const whistleblowingDesignationChangeSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("proposed") }),
  z.strictObject({ type: z.literal("withdrawn") }),
  z.strictObject({
    type: z.literal("designated"),
    application_number: z.number().int().positive().max(2147483647),
  }),
  z.strictObject({ type: z.literal("acknowledged") }),
  z.strictObject({ type: z.literal("release_proposed") }),
  z.strictObject({ type: z.literal("release_withdrawn") }),
  z.strictObject({
    type: z.literal("released"),
    application_number: z.number().int().positive().max(2147483647),
  }),
])
export type WhistleblowingDesignationChange = z.infer<typeof whistleblowingDesignationChangeSchema>

/** 指定の状態。案、取り下げ、指定、解除の案、解除。 */
export const WHISTLEBLOWING_DESIGNATION_STATUSES = [
  "proposed",
  "withdrawn",
  "designated",
  "release_proposed",
  "released",
] as const
export type WhistleblowingDesignationStatus = (typeof WHISTLEBLOWING_DESIGNATION_STATUSES)[number]

/**
 * 担当者（公益通報対応業務従事者）の指定の版。指定する従業員と受け持つ種類は最初の版から変えない。受け持ちを
 * 変えるときは解除して指定し直す。受諾した日は指定された本人が受諾した版で決まり、その後の版でも変えない。
 */
export const whistleblowingDesignationSchema = z.strictObject({
  id,
  expected_revision: revision,
  employee_id: id,
  kinds: distinct(z.enum(WHISTLEBLOWING_KINDS), WHISTLEBLOWING_KINDS.length).min(1),
  status: z.enum(WHISTLEBLOWING_DESIGNATION_STATUSES),
  acknowledged_on: date.nullable(),
  change: whistleblowingDesignationChangeSchema,
  reason: text(1000),
})
export type WhistleblowingDesignation = z.infer<typeof whistleblowingDesignationSchema>

/** 周知の方法。掲示、メール、説明会、研修、規程、その他。 */
export const WHISTLEBLOWING_NOTICE_METHODS = [
  "posting",
  "email",
  "meeting",
  "training",
  "regulation",
  "other",
] as const

/** 周知した内容の原本。Systemの添付の識別子と内容のハッシュか、本文のハッシュで指す。 */
export const whistleblowingNoticeContentSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("attachment"), attachment_id: id, sha256 }),
  z.strictObject({ type: z.literal("text_hash"), sha256 }),
])

/**
 * 周知の記録の版。周知した日、方法、相手、要約、原本を持つ。二つ目からの版は理由を持ち、取り消した記録は
 * `voided` の版で残す。周知が法令に足りるかは判定しない。
 */
export const whistleblowingNoticeSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    informed_on: date,
    method: z.enum(WHISTLEBLOWING_NOTICE_METHODS),
    audience: text(500),
    summary: text(3000),
    content: whistleblowingNoticeContentSchema.nullable(),
    status: z.enum(["recorded", "voided"]),
    reason: text(1000).nullable(),
  })
  .refine((value) => value.expected_revision === 0 || value.reason !== null, {
    message: "reason required",
    path: ["reason"],
  })
export type WhistleblowingNotice = z.infer<typeof whistleblowingNoticeSchema>

/**
 * 利益相反による除外の根拠。担当者が自分を外すと申し出た（`self_declared`）か、ほかの担当者が記録した（`recorded`）か。
 * 最初の版で決まり、後の版で変えない。
 */
export const WHISTLEBLOWING_EXCLUSION_BASES = ["self_declared", "recorded"] as const

/**
 * 通報ごとに担当者を外す記録の版（指針の第4の1(4)、事案に関係する者を関与させない措置）。外された担当者はその通報を
 * 読み書きできない。最初の版は `excluded` で、二つ目の版の `lifted` で外したことを取り消す。本人が申し出た除外は
 * 取り消せず、取り消すのは外された本人でない担当者だけ。理由は担当者だけが読み、通報の監査には残さない。
 */
export const whistleblowingExclusionSchema = z.strictObject({
  id,
  expected_revision: revision,
  report_id: id,
  employee_id: id,
  basis: z.enum(WHISTLEBLOWING_EXCLUSION_BASES),
  status: z.enum(["excluded", "lifted"]),
  reason: text(1000),
})
export type WhistleblowingExclusion = z.infer<typeof whistleblowingExclusionSchema>
