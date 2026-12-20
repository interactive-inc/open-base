import { z } from "zod"

const id = z.uuid().lowercase()
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/**
 * 規程と協定の種類。就業規則（work_rules）、その他の社内規程（rule）、時間外・休日労働の協定（overtime_agreement）、
 * その他の労使協定（agreement）。最初の版から変えない。
 */
export const REGULATION_KINDS = ["work_rules", "rule", "overtime_agreement", "agreement"] as const
export const regulationKindSchema = z.enum(REGULATION_KINDS)
export type RegulationKind = z.infer<typeof regulationKindSchema>

/** 協定の種類か。上限の値と更新の担当者は協定だけが持つ。 */
export const isAgreementKind = (kind: RegulationKind) =>
  kind === "overtime_agreement" || kind === "agreement"

/** 一つの版に置ける上限の値と原本の上限。 */
export const MAX_REGULATION_LIMITS = 50
export const MAX_REGULATION_DOCUMENTS = 20

/** 本文の上限の文字数。 */
export const MAX_REGULATION_BODY = 100000

/**
 * 協定に定めた上限の値。キーは他の機能が読むときの名前で、版の中で重複させない。値は整数で、時間の端数は分で書く。
 * 法定の上限と照らした判定はしない。
 */
export const regulationLimitSchema = z.strictObject({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
  label: z.string().trim().min(1).max(200),
  value: z.number().int().nonnegative().max(1000000),
  unit: z.enum(["minutes", "hours", "days", "times"]),
})
export type RegulationLimit = z.infer<typeof regulationLimitSchema>

/** 原本の添付。Systemの添付の内容のハッシュと名前で版に固定する。 */
export const regulationDocumentSchema = z.strictObject({
  attachment_id: z.uuid(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  file_name: z.string().min(1).max(255),
  content_type: z.string().min(1).max(255),
  byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
})
export type RegulationDocument = z.infer<typeof regulationDocumentSchema>

/** 協定の更新の担当者。有効期間の終わりの何日前から知らせるかを持つ。担当者はCompanyの従業員。 */
export const regulationRenewalSchema = z.strictObject({
  owner_employee_id: id,
  notice_days: z.number().int().min(0).max(365),
})
export type RegulationRenewal = z.infer<typeof regulationRenewalSchema>

/** 申請番号。Systemの申請と判断の番号で、承認を受けた申請だけを確定に使う。 */
export const regulationApplicationNumberSchema = z.number().int().positive().max(2147483647)

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({
    type: z.literal("established"),
    application_number: regulationApplicationNumberSchema,
  }),
  z.strictObject({ type: z.literal("cancelled") }),
])

export const regulationFieldsSchema = z.strictObject({
  id,
  expected_revision: z.number().int().min(0).max(2147483646),
  kind: regulationKindSchema,
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(MAX_REGULATION_BODY),
  /** 施行日。協定では有効期間の始まり。 */
  effective_from: date,
  /** 終了日。この日まで有効で、無ければ次の版の施行日まで続く。時間外・休日労働の協定では必須。 */
  effective_until: date.nullable(),
  limits: z.array(regulationLimitSchema).max(MAX_REGULATION_LIMITS),
  documents: z.array(regulationDocumentSchema).max(MAX_REGULATION_DOCUMENTS),
  renewal: regulationRenewalSchema.nullable(),
  /** 改定の要点。確定した版のある規程の下書きで必須にし、最初の版では持たない。 */
  amendment_summary: z.string().trim().min(1).max(2000).nullable(),
  change,
  reason: z.string().trim().min(1).max(1000),
})
type RegulationFields = z.infer<typeof regulationFieldsSchema>

/** 一つの版の中で成り立つ規則。版をまたぐ規則は `RegulationEntity` が持つ。 */
export function isWellFormedRegulation(value: RegulationFields) {
  const keys = value.limits.map((limit) => limit.key)
  const documents = value.documents.map((document) => document.attachment_id)
  const agreement = isAgreementKind(value.kind)
  return (
    (value.effective_until === null || value.effective_from <= value.effective_until) &&
    (value.kind !== "overtime_agreement" || value.effective_until !== null) &&
    (agreement || value.limits.length === 0) &&
    (value.renewal === null || (agreement && value.effective_until !== null)) &&
    new Set(keys).size === keys.length &&
    new Set(documents).size === documents.length
  )
}

/**
 * 規程か協定の一つの版。下書き（drafted）、承認を受けた確定（established）、一度も確定していない規程の取消
 * （cancelled）を `change` で区別する。改定は確定した規程に下書きを足し、承認を受けてから確定の版を足す。
 */
export const regulationCommandSchema = regulationFieldsSchema.refine(
  isWellFormedRegulation,
  "invalid regulation",
)
export type RegulationCommand = z.infer<typeof regulationCommandSchema>

/** 従業員が確定の版を確認したことの記録。確認する版を指定する。 */
export const regulationAcknowledgmentCommandSchema = z.strictObject({
  revision: z.number().int().min(1).max(2147483647),
})
export type RegulationAcknowledgmentCommand = z.infer<typeof regulationAcknowledgmentCommandSchema>
