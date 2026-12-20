import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const id = z.uuid().lowercase()
const revision = z.number().int().min(1).max(2147483647)
const expectedRevision = z.number().int().min(0).max(2147483646)
/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(1000).optional()
const unique = (values: readonly string[]) => new Set(values).size === values.length

/** 一つの目標に指定できる閲覧者の上限。 */
export const MAX_TARGET_VIEWERS = 50
/** 見通しに数える商談と受注の、それぞれの上限。超えると見通しを出さない。 */
export const MAX_TARGET_SOURCES = 500

/** 円の整数。浮動小数点の端数を持たない。 */
export const yenSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

/** 確度を掛ける商談の段階。失注と取消は数えない。 */
export const FORECAST_STAGES = ["lead", "qualified", "negotiating"] as const

/**
 * 目標の対象。会社全体、組織、担当者の従業員のどれか。登録した後は変えない。組織と担当者は Company の公開操作で
 * 今日の状態を確かめる。
 */
export const targetScopeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("company") }),
  z.strictObject({ kind: z.literal("organization"), organization_id: id }),
  z.strictObject({ kind: z.literal("employee"), employee_id: id }),
])
export type TargetScope = z.infer<typeof targetScopeSchema>

/** 結び付ける会社目標の版。目標の公開操作で、保存と同じバッチで閲覧できる有効な目標かを確かめる。 */
export const targetObjectiveSchema = z.strictObject({ id, revision })

/** 閲覧の範囲。登録した人、責任者、担当者の目標の本人は常に閲覧できる。既定は明示の閲覧者が無い、最も狭い範囲。 */
export const targetVisibilitySchema = z.strictObject({
  viewer_ids: z.array(id).max(MAX_TARGET_VIEWERS).refine(unique, "duplicate viewer"),
})
export type TargetVisibility = z.infer<typeof targetVisibilitySchema>

export const targetFieldsSchema = z.strictObject({
  id,
  expected_revision: expectedRevision,
  title: z.string().trim().min(1).max(200),
  scope: targetScopeSchema,
  /** 期間の始まりの日と終わりの日。どちらの日も含む。登録した後は変えない。 */
  starts_on: date,
  ends_on: date,
  /** 期間の受注額の目標。円の整数。 */
  amount_yen: yenSchema,
  /** 責任者の従業員。 */
  owner_id: id,
  objective: targetObjectiveSchema.nullable().default(null),
  visibility: targetVisibilitySchema.default({ viewer_ids: [] }),
  action: z.enum(["register", "amend", "cancel"]),
  reason,
})

export const isWellFormedTarget = (value: z.infer<typeof targetFieldsSchema>) =>
  value.starts_on <= value.ends_on

/** 営業目標の一つの版。登録、変更、取消を `action` で区別する。 */
export const targetCommandSchema = targetFieldsSchema.refine(isWellFormedTarget, "invalid target")
export type TargetCommand = z.infer<typeof targetCommandSchema>

/** 段階ごとの確度。0から100の整数の百分率。 */
const rate = z.number().int().min(0).max(100)
export const targetRatesSchema = z.strictObject({
  lead: rate,
  qualified: rate,
  negotiating: rate,
})
export type TargetRates = z.infer<typeof targetRatesSchema>

/**
 * 期間の確度の一つの版。期間は一つの確度に一つで、登録した後は変えない。見通しは目標と同じ期間の確度の最新の版を使う。
 */
export const targetProbabilityCommandSchema = z
  .strictObject({
    id,
    expected_revision: expectedRevision,
    starts_on: date,
    ends_on: date,
    rates: targetRatesSchema,
    action: z.enum(["define", "revise"]),
    reason,
  })
  .refine((value) => value.starts_on <= value.ends_on, "invalid period")
export type TargetProbabilityCommand = z.infer<typeof targetProbabilityCommandSchema>

/** 見込みの写しを取る指示。写す目標の最新の版を指定し、古い版を前提にした写しは競合として拒否する。 */
export const targetSnapshotCommandSchema = z.strictObject({
  id,
  target_id: id,
  target_revision: revision,
  reason,
})
export type TargetSnapshotCommand = z.infer<typeof targetSnapshotCommandSchema>
