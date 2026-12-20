import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 一人の人物について一度に読む所属の上限。期間の重なりと異動先の検査は人物の所属をすべて読む。 */
export const MAX_PERSON_AFFILIATIONS = 200
/** メモの本文の上限の文字数。 */
export const MAX_AFFILIATION_NOTE_BODY = 10000

/**
 * 所属の終わり方。退任や退職（left）、同じ人物の同じ組織の次の所属への異動（transferred）、終わり方を確かめて
 * いない終了（unknown）。終了日がある所属だけが持つ。
 */
export const affiliationEndingSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("left") }),
  z.strictObject({ type: z.literal("transferred"), next_id: id }),
  z.strictObject({ type: z.literal("unknown") }),
])
export type AffiliationEnding = z.infer<typeof affiliationEndingSchema>

/** 終了日が開始日より後で、終わり方が終了日と対応し、異動先が自分でないか。 */
export function isWellFormedAffiliation(value: {
  id: string
  starts_on: string
  ends_on: string | null
  ending: AffiliationEnding | null
}) {
  return (
    (value.ends_on === null || value.starts_on < value.ends_on) &&
    (value.ending === null) === (value.ends_on === null) &&
    (value.ending?.type !== "transferred" || value.ending.next_id !== value.id)
  )
}

/**
 * 社外の人物が、社外の組織の、任意の部署に、任意の役職でいた期間。期間は開始日を含み終了日を含まない。兼任は別の
 * 所属として持つ。人物、組織、部署は最初の版から変えず、異動は次の所属を足して終了日と終わり方で記録する。誤って
 * 記録した所属は取消（voided）にし、版を足さない。自社が把握した情報で、社内の所属とは別に持つ。
 */
export const affiliationCommandSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    person_id: id,
    organization_id: id,
    department_id: id.nullable(),
    title: z.string().trim().min(1).max(200).nullable(),
    starts_on: date,
    ends_on: date.nullable(),
    ending: affiliationEndingSchema.nullable(),
    status: z.enum(["active", "voided"]),
    reason,
  })
  .refine(isWellFormedAffiliation, "invalid affiliation period")
export type AffiliationCommand = z.infer<typeof affiliationCommandSchema>

/** 相手側の決裁の流れでの役割。起案（drafter）、決裁（approver）、影響（influencer）、利用者（user）。 */
export const AFFILIATION_ROLE_KINDS = ["drafter", "approver", "influencer", "user"] as const

/** 役割を把握した根拠。名刺、本人の申告、推測、面談、文書、その他。 */
export const AFFILIATION_ROLE_EVIDENCE = [
  "business_card",
  "self_reported",
  "inferred",
  "meeting",
  "document",
  "other",
] as const

/**
 * 所属に付ける、相手側の決裁の流れでの役割。自社が把握した情報で、事実の正本にも社内の判断資格にもしない。根拠と
 * 確かめた日を持ち、記録した人は版を記録したアカウント（`actor_account_id`）で残す。所属と役割は最初の版から
 * 変えず、取り下げ（retracted）た役割には版を足さない。
 */
export const affiliationRoleCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  affiliation_id: id,
  role: z.enum(AFFILIATION_ROLE_KINDS),
  evidence: z.enum(AFFILIATION_ROLE_EVIDENCE),
  checked_on: date,
  status: z.enum(["active", "retracted"]),
  reason,
})
export type AffiliationRoleCommand = z.infer<typeof affiliationRoleCommandSchema>

/**
 * 所属へのメモ。個人情報として読める人を絞る。所属は最初の版から変えず、取り下げ（retracted）たメモには版を
 * 足さない。本文は監査に含めない。
 */
export const affiliationNoteCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  affiliation_id: id,
  body: z.string().trim().min(1).max(MAX_AFFILIATION_NOTE_BODY),
  status: z.enum(["active", "retracted"]),
  reason,
})
export type AffiliationNoteCommand = z.infer<typeof affiliationNoteCommandSchema>
