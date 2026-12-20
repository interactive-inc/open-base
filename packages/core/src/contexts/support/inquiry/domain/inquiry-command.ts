import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const reason = z.string().trim().min(1).max(3000)

/** 件名の上限の文字数。 */
export const MAX_INQUIRY_SUBJECT = 200
/** 問い合わせの内容と、対応の経過の一件の本文の上限の文字数。 */
export const MAX_INQUIRY_BODY = 20000
/** 一度の本人の開示で返す問い合わせの上限。 */
export const MAX_INQUIRY_DISCLOSURE = 50

/** 受け付けた経路。メール、電話、フォーム、チャット、対面、その他。 */
export const INQUIRY_CHANNELS = ["email", "phone", "form", "chat", "in_person", "other"] as const

/**
 * 問い合わせの状態。新規、対応中、相手の返事待ち、解決、終了、再開。終了した問い合わせを再開すると、同じ問い合わせ
 * の続きとして `reopened` から進める。
 */
export const INQUIRY_STATUSES = [
  "new",
  "in_progress",
  "waiting_on_customer",
  "resolved",
  "closed",
  "reopened",
] as const
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number]

/** 相手が消費者か事業者か。消費者契約法の区別に使う。分からなければ null。 */
export const CUSTOMER_TYPES = ["consumer", "business"] as const

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/**
 * 問い合わせの相手。社外の人物（任意でその人の連絡先の一つ）、社外の組織、取引先、社内の従業員、台帳にいない相手の
 * どれか。台帳にいない相手は、名乗った名前と住所や連絡先を受け取ったまま残し、名前やメールアドレスの一致で人物や
 * 組織に結び付けない。法人番号を名乗った場合は13桁で持ち、組織の法人番号との一致を結び付けの根拠にできる。
 */
const ledgerRequesters = [
  z.strictObject({ type: z.literal("person"), person_id: id, contact_id: id.nullable() }),
  z.strictObject({ type: z.literal("organization"), organization_id: id }),
  z.strictObject({ type: z.literal("counterparty"), counterparty_id: id }),
  z.strictObject({ type: z.literal("employee"), employee_id: id }),
] as const

export const inquiryRequesterSchema = z.discriminatedUnion("type", [
  ...ledgerRequesters,
  z.strictObject({
    type: z.literal("unknown"),
    name: asGiven(200),
    address: asGiven(500).nullable(),
    corporate_number: z
      .string()
      .regex(/^\d{13}$/u)
      .nullable(),
  }),
])
export type InquiryRequester = z.infer<typeof inquiryRequesterSchema>

/**
 * 問い合わせの版。件名、内容、経路、受け付けた日時、相手は最初の版から変えず、対応の経過は別の記録に追記する。
 * 担当者はSystemの主体（人かエージェント）で、版を足して替える。消費者か事業者かは分かったときに版を足して記録する。
 * 公益通報はこの記録で受け付けず、通報の機能で受け付ける。
 */
export const inquiryCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  subject: z.string().trim().min(1).max(MAX_INQUIRY_SUBJECT),
  body: z.string().trim().min(1).max(MAX_INQUIRY_BODY),
  channel: z.enum(INQUIRY_CHANNELS),
  received_at: z.iso.datetime({ offset: true }),
  requester: inquiryRequesterSchema,
  customer_type: z.enum(CUSTOMER_TYPES).nullable(),
  assignee_id: id.nullable(),
  status: z.enum(INQUIRY_STATUSES),
  reason,
})
export type InquiryCommand = z.infer<typeof inquiryCommandSchema>

/**
 * 保存した問い合わせの版。消去した問い合わせは件名、内容、台帳にいない相手の名前と住所、理由が null になる。
 */
export const storedInquirySchema = inquiryCommandSchema.extend({
  subject: z.string().nullable(),
  body: z.string().nullable(),
  reason: z.string().nullable(),
  requester: z.discriminatedUnion("type", [
    ...ledgerRequesters,
    z.strictObject({
      type: z.literal("unknown"),
      name: z.string().nullable(),
      address: z.string().nullable(),
      corporate_number: z.string().nullable(),
    }),
  ]),
})
export type StoredInquiry = z.infer<typeof storedInquirySchema>

/** 対応の経過の種類。相手への回答（response）と社内のメモ（note）。 */
export const INQUIRY_ENTRY_KINDS = ["response", "note"] as const

/**
 * 対応の経過の一件。追記だけで、版を足さない。訂正は訂正する記録を指す新しい記録を足し、元の記録を残す。一つの
 * 記録を訂正できるのは一度で、訂正をさらに訂正するときは訂正の記録を指す。回答は相手への返事を記録するだけで送らず、
 * 送る経路（`channel`）を持つ。送信はSystemの配信が担う。宣伝の内容は回答に含めない。
 */
const inquiryEntryObject = z.strictObject({
  id,
  expected_revision: z.literal(0),
  inquiry_id: id,
  kind: z.enum(INQUIRY_ENTRY_KINDS),
  channel: z.enum(INQUIRY_CHANNELS).nullable(),
  corrects_id: id.nullable(),
  body: z.string().trim().min(1).max(MAX_INQUIRY_BODY),
})
export const inquiryEntryCommandSchema = inquiryEntryObject
  .refine(
    (value) => (value.kind === "response") === (value.channel !== null),
    "a response has a channel and a note has none",
  )
  .refine((value) => value.corrects_id !== value.id, "an entry cannot correct itself")
export type InquiryEntryCommand = z.infer<typeof inquiryEntryCommandSchema>

/** 保存した対応の経過。消去した問い合わせの記録は本文が null になる。 */
export const storedInquiryEntrySchema = inquiryEntryObject.extend({ body: z.string().nullable() })
export type StoredInquiryEntry = z.infer<typeof storedInquiryEntrySchema>

/** 結び付けの根拠。人の確認（human_confirmed）か、名乗った法人番号と組織の法人番号の一致（corporate_number_match）。 */
export const INQUIRY_LINK_BASES = ["human_confirmed", "corporate_number_match"] as const

/** 確認に使った材料。返信、電話、書類、面談、法人番号、その他。 */
export const INQUIRY_LINK_EVIDENCE = [
  "reply",
  "call",
  "document",
  "meeting",
  "corporate_number",
  "other",
] as const

/**
 * 台帳にいない相手を、後から社外の人物か組織に結び付ける記録。提案（proposed）から確定（confirmed）か却下
 * （rejected）へ進め、確定した結び付けは取り下げ（withdrawn）だけができる。確定は人の確認か法人番号の一致に限り、
 * 名前やメールアドレスの一致では確定しない。問い合わせ、結び付け先、根拠は最初の版から変えない。
 */
const inquiryLinkObject = z.strictObject({
  id,
  expected_revision: revision,
  inquiry_id: id,
  target: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("person"), person_id: id }),
    z.strictObject({ type: z.literal("organization"), organization_id: id }),
  ]),
  basis: z.enum(INQUIRY_LINK_BASES),
  evidence: z.enum(INQUIRY_LINK_EVIDENCE),
  status: z.enum(["proposed", "confirmed", "rejected", "withdrawn"]),
  reason,
})
export const inquiryLinkCommandSchema = inquiryLinkObject.refine(
  (value) =>
    value.basis !== "corporate_number_match" ||
    (value.target.type === "organization" && value.evidence === "corporate_number"),
  "a corporate number match links an organization with the corporate number as evidence",
)
export type InquiryLinkCommand = z.infer<typeof inquiryLinkCommandSchema>
export type InquiryLinkStatus = InquiryLinkCommand["status"]

/** 保存した結び付け。消去した問い合わせの記録は理由が null になる。 */
export const storedInquiryLinkSchema = inquiryLinkObject.extend({ reason: z.string().nullable() })
export type StoredInquiryLink = z.infer<typeof storedInquiryLinkSchema>

/**
 * カスタマーハラスメントの事案。最初の版で、申し出た日と申し出た従業員を記録する（flagged）。次の版で、設定で
 * 指定したロールへの引き上げを記録する（escalated）。引き上げた事案は戻さず、版を足さない。一つの問い合わせに
 * 事案は一つ。
 */
const inquiryHarassmentObject = z.strictObject({
  id,
  expected_revision: revision,
  inquiry_id: id,
  raised_on: date,
  raised_by_employee_id: id,
  action: z.enum(["flagged", "escalated"]),
  escalated_to: z.string().min(3).max(100).nullable(),
  reason,
})
export const inquiryHarassmentCommandSchema = inquiryHarassmentObject.refine(
  (value) => (value.action === "escalated") === (value.escalated_to !== null),
  "an escalation names the role and a flag does not",
)
export type InquiryHarassmentCommand = z.infer<typeof inquiryHarassmentCommandSchema>

/** 保存した事案の版。消去した問い合わせの記録は理由が null になる。 */
export const storedInquiryHarassmentSchema = inquiryHarassmentObject.extend({
  reason: z.string().nullable(),
})
export type StoredInquiryHarassment = z.infer<typeof storedInquiryHarassmentSchema>

/**
 * 問い合わせの内容の消去。`retention_expired` は保存期間を過ぎた終了した問い合わせ、`individual_number` は個人番号が
 * 紛れ込んだ問い合わせで、期間を待たずに消す。理由は自由記述にせず、この区分で残す。
 */
export const inquiryErasureCommandSchema = z.strictObject({
  inquiry_id: id,
  basis: z.enum(["retention_expired", "individual_number"]),
})
export type InquiryErasureCommand = z.infer<typeof inquiryErasureCommandSchema>
