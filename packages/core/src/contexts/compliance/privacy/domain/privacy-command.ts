import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = (max: number) => z.string().trim().min(1).max(max)
const reason = text(3000)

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
    .min(1)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/** 一度に書き出す記録の上限。超えるときは請求を分ける。 */
export const MAX_PRIVACY_DISCLOSURE_RECORDS = 1000

/**
 * 請求の種類。開示（33条）、訂正・追加・削除（34条）、利用の停止（35条1項）、消去（35条1項）、第三者への提供の停止
 * （35条3項）、第三者提供の記録の開示（33条5項）。
 */
export const PRIVACY_REQUEST_KINDS = [
  "disclosure",
  "correction",
  "suspension",
  "erasure",
  "third_party_stop",
  "provision_record_disclosure",
] as const
export type PrivacyRequestKind = (typeof PRIVACY_REQUEST_KINDS)[number]

/** 請求の状態。受付、本人確認中、対応中、対応済み、一部の対応、拒否、取り下げ。 */
export const PRIVACY_REQUEST_STATUSES = [
  "received",
  "verifying",
  "in_progress",
  "responded",
  "partially_responded",
  "refused",
  "withdrawn",
] as const
export type PrivacyRequestStatus = (typeof PRIVACY_REQUEST_STATUSES)[number]

/** 応じない部分を含む終わり方。Systemの承認を要する。 */
export const PRIVACY_NON_COMPLIANCE_STATUSES = ["refused", "partially_responded"] as const
export type PrivacyNonComplianceStatus = (typeof PRIVACY_NON_COMPLIANCE_STATUSES)[number]

/** 対象のデータの区分。本人の識別、連絡先、雇用、問い合わせ、取引、第三者提供の記録、その他。 */
export const PRIVACY_DATA_CATEGORIES = [
  "identity",
  "contact",
  "employment",
  "inquiry",
  "transaction",
  "provision_record",
  "other",
] as const

/**
 * 請求者。社外の人物、従業員、台帳にいない人のどれか。台帳にいない人は、名乗った名前と連絡先を受け取ったまま残し、
 * 名前の一致で人物や従業員に結び付けない。
 */
export const privacyRequesterSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("person"), person_id: id }),
  z.strictObject({ type: z.literal("employee"), employee_id: id }),
  z.strictObject({
    type: z.literal("unknown"),
    name: asGiven(200),
    contact: asGiven(500).nullable(),
  }),
])
export type PrivacyRequester = z.infer<typeof privacyRequesterSchema>

/**
 * 代理人。法定代理人（未成年者の親権者、成年後見人など）か、本人が委任した代理人。代理の権限を示す書類の種類を持つ。
 * 書類が本物かどうかは判定しない。
 */
export const privacyAgentSchema = z.strictObject({
  kind: z.enum(["legal_representative", "delegated_agent"]),
  name: asGiven(200),
  authority_evidence: z.enum([
    "family_register",
    "guardianship_registration",
    "power_of_attorney",
    "other",
  ]),
})

/**
 * 請求の版。種類、請求者、代理人、受け付けた日時は最初の版から変えない。期限は利用者が決めた日で、法定の期限を
 * 計算しない。応じない部分を含めて終えるときは、前の版で終わり方と理由を `proposal` に書き、その版をSystemの申請で
 * 承認してから、承認の番号を付けて終える。
 */
export const privacyRequestCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  kind: z.enum(PRIVACY_REQUEST_KINDS),
  requester: privacyRequesterSchema,
  agent: privacyAgentSchema.nullable(),
  scope: z.strictObject({
    description: text(3000),
    categories: distinct(z.enum(PRIVACY_DATA_CATEGORIES), PRIVACY_DATA_CATEGORIES.length),
  }),
  received_at: z.iso.datetime({ offset: true }),
  due_on: date.nullable(),
  status: z.enum(PRIVACY_REQUEST_STATUSES),
  /** 応じない部分を含めて終えるときの案。承認に回す版で書く。 */
  proposal: z
    .strictObject({
      status: z.enum(PRIVACY_NON_COMPLIANCE_STATUSES),
      non_compliance_reason: text(3000),
    })
    .nullable(),
  /** 終えた版で、本人に伝えた内容の要約と、応じなかった理由と、承認の番号を持つ。 */
  response: z
    .strictObject({
      summary: text(3000),
      non_compliance_reason: text(3000).nullable(),
      application_number: z.number().int().positive().max(2147483647).nullable(),
    })
    .nullable(),
  reason,
})
export type PrivacyRequestCommand = z.infer<typeof privacyRequestCommandSchema>

/** 本人確認の対象。請求者本人か代理人。 */
export const PRIVACY_VERIFICATION_SUBJECTS = ["requester", "agent"] as const
/** 本人確認の方法。対面の書類、郵送の書類、登録済みのアカウント、登録済みの番号への折り返し、その他。 */
export const PRIVACY_VERIFICATION_METHODS = [
  "in_person_document",
  "mailed_document",
  "registered_account",
  "registered_phone_callback",
  "other",
] as const

/**
 * 本人確認の記録。追記だけで、確認した人は記録した人のアカウント、確認した日時は `verified_at` で持つ。確かめた結果は
 * 人が判断した結果で、書類の真偽をこの基盤は判定しない。やり直したときは新しい記録を足し、最後の記録を使う。
 */
export const privacyVerificationCommandSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  request_id: id,
  subject: z.enum(PRIVACY_VERIFICATION_SUBJECTS),
  method: z.enum(PRIVACY_VERIFICATION_METHODS),
  result: z.enum(["verified", "failed"]),
  verified_at: z.iso.datetime({ offset: true }),
  note: text(1000).nullable(),
})
export type PrivacyVerificationCommand = z.infer<typeof privacyVerificationCommandSchema>

/** 他の業務の記録の版への参照。中身は写さない。 */
const recordReference = z.strictObject({ id, revision: z.number().int().positive() })

/**
 * 訂正の参照。訂正は所有する業務の操作で行い、ここには訂正した版を指す参照だけを残す。社外の人物の版、従業員の版、
 * 問い合わせの訂正の経過、それ以外の業務（所有者と参照を文字で持つ）。
 */
export const privacyCorrectionTargetSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("person"),
    person_id: id,
    revision: z.number().int().positive(),
  }),
  z.strictObject({
    type: z.literal("employee"),
    employee_id: id,
    revision: z.number().int().positive(),
  }),
  z.strictObject({ type: z.literal("inquiry_entry"), inquiry_id: id, entry_id: id }),
  z.strictObject({ type: z.literal("other"), owner: text(100), reference: text(500) }),
])
export type PrivacyCorrectionTarget = z.infer<typeof privacyCorrectionTargetSchema>

/**
 * 請求に応じて行ったことの記録のうち、利用者が直接書くもの。訂正の参照と、利用や第三者への提供を止めた範囲。
 * 開示と消去の記録は、書き出しと引き渡しの操作が作る。
 */
const correctionAction = z.strictObject({
  kind: z.literal("correction"),
  target: privacyCorrectionTargetSchema,
  description: text(3000),
})
const suspensionAction = z.strictObject({
  kind: z.literal("suspension"),
  scope: z.enum(["use", "third_party_provision"]),
  categories: distinct(z.enum(PRIVACY_DATA_CATEGORIES), PRIVACY_DATA_CATEGORIES.length),
  description: text(3000),
  effective_on: date,
})
export const privacyActionCommandSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  request_id: id,
  action: z.discriminatedUnion("kind", [correctionAction, suspensionAction]),
})
export type PrivacyActionCommand = z.infer<typeof privacyActionCommandSchema>

/**
 * 書き出す元。問い合わせ（問い合わせの開示の操作）、この業務の第三者提供と受領の記録、請求者の人物に結び付いた
 * 株主名簿の記載（株主名簿の公開の読み取り）。
 */
export const PRIVACY_DISCLOSURE_SOURCES = ["inquiry", "provision", "shareholder"] as const
export type PrivacyDisclosureSource = (typeof PRIVACY_DISCLOSURE_SOURCES)[number]

/** 開示の書き出しの依頼。書き出した記録の識別子と版だけを残し、中身は写さない。 */
export const privacyDisclosureCommandSchema = z.strictObject({
  id,
  request_id: id,
  sources: distinct(z.enum(PRIVACY_DISCLOSURE_SOURCES), PRIVACY_DISCLOSURE_SOURCES.length),
})
export type PrivacyDisclosureCommand = z.infer<typeof privacyDisclosureCommandSchema>

/** 書き出した元ごとの参照。見えなかった記録は件数だけを持つ。 */
export const privacyDisclosureReferenceSchema = z.strictObject({
  source: z.enum(PRIVACY_DISCLOSURE_SOURCES),
  records: z.array(recordReference).max(MAX_PRIVACY_DISCLOSURE_RECORDS),
  withheld: z.number().int().min(0),
})
export type PrivacyDisclosureReference = z.infer<typeof privacyDisclosureReferenceSchema>

/** 消去できない理由。法令か訴訟による保全、保存期間の設定との衝突、法定の保存の義務、その他。 */
export const PRIVACY_ERASURE_BLOCKS = [
  "legal_hold",
  "retention_period",
  "statutory_retention",
  "other",
] as const

/** 利用者が消去できない理由として申し出られる区分。保存期間の衝突は所有する業務が判断する。 */
const declaredBlock = z.strictObject({
  reason_kind: z.enum(["legal_hold", "statutory_retention", "other"]),
  detail: text(1000),
})

/**
 * 消去の引き渡しの依頼。従業員は会社と従業員台帳の個人データの消去の申請に、問い合わせは問い合わせの消去に渡し、
 * この業務は直接消さない。株主名簿の記載は請求者の人物に結び付いていることを確かめ、名簿に残す義務（会社法121条、
 * 125条）による消せない理由を残す。保全や法定の保存の義務で消せないと分かっているときは `blocked` で理由だけを残す。
 */
export const privacyErasureCommandSchema = z.strictObject({
  id,
  request_id: id,
  target: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("employee"), employee_id: id, template_code: text(100) }),
    z.strictObject({
      type: z.literal("inquiry"),
      inquiry_id: id,
      basis: z.enum(["retention_expired", "individual_number"]),
    }),
    z.strictObject({ type: z.literal("shareholder"), shareholder_id: id }),
    z.strictObject({ type: z.literal("other"), owner: text(100), description: text(1000) }),
  ]),
  blocked: declaredBlock.nullable(),
})
export type PrivacyErasureCommand = z.infer<typeof privacyErasureCommandSchema>
export type PrivacyErasureTarget = PrivacyErasureCommand["target"]

/** 引き渡しの結果。申請した、消した、消すものが無かった、消せなかった。 */
export const privacyErasureOutcomeSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("handed_off"),
    application_number: z.number().int().positive(),
    preserved_count: z.number().int().min(0),
  }),
  z.strictObject({ type: z.literal("erased"), revision: z.number().int().positive() }),
  z.strictObject({
    type: z.literal("nothing_to_erase"),
    detail: z.enum(["already_erased", "not_found"]),
  }),
  z.strictObject({
    type: z.literal("blocked"),
    reason_kind: z.enum(PRIVACY_ERASURE_BLOCKS),
    detail: text(1000),
  }),
])
export type PrivacyErasureOutcome = z.infer<typeof privacyErasureOutcomeSchema>

/** 保存する対応の記録。訂正、利用の停止、開示、消去の引き渡しのどれか。 */
export const storedPrivacyActionSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  request_id: id,
  action: z.discriminatedUnion("kind", [
    correctionAction,
    suspensionAction,
    z.strictObject({
      kind: z.literal("disclosure"),
      references: z
        .array(privacyDisclosureReferenceSchema)
        .min(1)
        .max(PRIVACY_DISCLOSURE_SOURCES.length),
    }),
    z.strictObject({
      kind: z.literal("erasure"),
      target: privacyErasureCommandSchema.shape.target,
      outcome: privacyErasureOutcomeSchema,
    }),
  ]),
})
export type StoredPrivacyAction = z.infer<typeof storedPrivacyActionSchema>

/** 第三者提供と受領の相手。社外の組織か人物か、台帳にいない相手の名前と住所。 */
const counterpartySchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("organization"), organization_id: id }),
  z.strictObject({ type: z.literal("person"), person_id: id }),
  z.strictObject({ type: z.literal("text"), name: asGiven(200), address: asGiven(500).nullable() }),
])

/** 記録の本人。社外の人物、従業員か、本人を特定するに足りる事項の文字。 */
export const privacyProvisionSubjectSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("person"), person_id: id }),
  z.strictObject({ type: z.literal("employee"), employee_id: id }),
  z.strictObject({ type: z.literal("text"), description: asGiven(500) }),
])

/**
 * 提供の根拠。本人の同意（27条1項、28条1項）、オプトアウトの届出による提供（27条2項）、法令に基づくなどの例外
 * （27条1項各号）、その他。例外による提供は記録の義務が無いが、記録してもよい。
 */
export const PRIVACY_LEGAL_BASES = ["consent", "opt_out", "statutory_exception", "other"] as const

/**
 * 記録の作り方（施行規則19条、23条）。提供のたびに作る（each）、継続か反復の提供を一括して作る（bulk）、本人への物品
 * か役務の提供に関する契約書などで代える（contract）。
 */
export const PRIVACY_RECORDING_METHODS = ["each", "bulk", "contract"] as const
export type PrivacyRecordingMethod = (typeof PRIVACY_RECORDING_METHODS)[number]

/**
 * 第三者提供（provided）と第三者からの受領（received）の記録の版。向きは最初の版から変えない。受領では、提供者が
 * どう取得したかの確認（法30条1項2号、施行規則22条）を持つ。保存の期限は施行規則21条と25条で計算して保存する。
 */
export const privacyProvisionCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  direction: z.enum(["provided", "received"]),
  counterparty: counterpartySchema,
  /** 相手が法人のときの代表者の氏名。 */
  counterparty_representative: asGiven(200).nullable(),
  /** 相手の所在国。ISO 3166-1 の2文字。 */
  country: z.string().regex(/^[A-Z]{2}$/u),
  subjects: distinct(privacyProvisionSubjectSchema, 100),
  data_items: distinct(text(200), 50),
  legal_basis: z.enum(PRIVACY_LEGAL_BASES),
  recording_method: z.enum(PRIVACY_RECORDING_METHODS),
  /** 記録に代えた契約書などの参照。契約書で代えたときだけ持つ。 */
  contract_reference: text(500).nullable(),
  first_provided_on: date,
  last_provided_on: date,
  /** 受領で、提供者が個人データを取得した経緯を確かめた方法と内容。 */
  acquisition: z
    .strictObject({
      method: z.enum(["declaration", "document", "other"]),
      description: text(3000),
    })
    .nullable(),
  /** オプトアウトによる受領で、提供者の届出が公表されていることを確かめたか。 */
  opt_out_published: z.boolean().nullable(),
  reason,
})
export type PrivacyProvisionCommand = z.infer<typeof privacyProvisionCommandSchema>

/** 保存した記録の版。保存の期限を持つ。 */
export const storedPrivacyProvisionSchema = privacyProvisionCommandSchema.extend({
  retain_until: date,
})
export type StoredPrivacyProvision = z.infer<typeof storedPrivacyProvisionSchema>

/**
 * 保有個人データの公表事項（法32条）の版。事業者の名称、利用目的、請求の手続き、苦情の窓口などを本文に書く。公表した
 * 日を持ち、版を足して改める。
 */
export const privacyNoticeCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  title: text(200),
  body: text(20000),
  published_on: date.nullable(),
  reason,
})
export type PrivacyNoticeCommand = z.infer<typeof privacyNoticeCommandSchema>
