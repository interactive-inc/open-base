import { z } from "zod"
import { privacyFieldsRules } from "@open-base/core/compliance/privacy/lib/privacy-fields-rules"
import { PrivacyRequestValue } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"

export type PrivacyCorrectionTarget = z.infer<typeof privacyCorrectionTargetSchema>

export type PrivacyDisclosureSource = (typeof PRIVACY_DISCLOSURE_SOURCES)[number]

export type PrivacyDisclosureReference = z.infer<typeof privacyDisclosureReferenceSchema>

export type PrivacyErasureCommand = z.infer<typeof privacyErasureCommandSchema>

export type PrivacyErasureTarget = PrivacyErasureCommand["target"]

export type PrivacyErasureOutcome = z.infer<typeof privacyErasureOutcomeSchema>

export type StoredPrivacyAction = z.infer<typeof storedPrivacyActionSchema>

/** 他の業務の記録の版への参照。中身は写さない。 */
const recordReference = z.strictObject({
  id: privacyFieldsRules.id,
  revision: z.number().int().positive(),
})

/**
 * 訂正の参照。訂正は所有する業務の操作で行い、ここには訂正した版を指す参照だけを残す。社外の人物の版、従業員の版、
 * 問い合わせの訂正の経過、それ以外の業務（所有者と参照を文字で持つ）。
 */
const privacyCorrectionTargetSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("person"),
    person_id: privacyFieldsRules.id,
    revision: z.number().int().positive(),
  }),
  z.strictObject({
    type: z.literal("employee"),
    employee_id: privacyFieldsRules.id,
    revision: z.number().int().positive(),
  }),
  z.strictObject({
    type: z.literal("inquiry_entry"),
    inquiry_id: privacyFieldsRules.id,
    entry_id: privacyFieldsRules.id,
  }),
  z.strictObject({
    type: z.literal("other"),
    owner: privacyFieldsRules.text(100),
    reference: privacyFieldsRules.text(500),
  }),
])

/**
 * 請求に応じて行ったことの記録のうち、利用者が直接書くもの。訂正の参照と、利用や第三者への提供を止めた範囲。
 * 開示と消去の記録は、書き出しと引き渡しの操作が作る。
 */
const privacyCorrectionActionSchema = z.strictObject({
  kind: z.literal("correction"),
  target: privacyCorrectionTargetSchema,
  description: privacyFieldsRules.text(3000),
})

const privacySuspensionActionSchema = z.strictObject({
  kind: z.literal("suspension"),
  scope: z.enum(["use", "third_party_provision"]),
  categories: privacyFieldsRules.distinct(
    z.enum(PrivacyRequestValue.PRIVACY_DATA_CATEGORIES),
    PrivacyRequestValue.PRIVACY_DATA_CATEGORIES.length,
  ),
  description: privacyFieldsRules.text(3000),
  effective_on: privacyFieldsRules.date,
})

/**
 * 書き出す元。問い合わせ（問い合わせの開示の操作）、この業務の第三者提供と受領の記録、請求者の人物に結び付いた
 * 株主名簿の記載（株主名簿の公開の読み取り）。
 */
const PRIVACY_DISCLOSURE_SOURCES = ["inquiry", "provision", "shareholder"] as const

/** 書き出した元ごとの参照。見えなかった記録は件数だけを持つ。 */
const privacyDisclosureReferenceSchema = z.strictObject({
  source: z.enum(PRIVACY_DISCLOSURE_SOURCES),
  records: z.array(recordReference).max(privacyFieldsRules.MAX_PRIVACY_DISCLOSURE_RECORDS),
  withheld: z.number().int().min(0),
})

/** 消去できない理由。法令か訴訟による保全、保存期間の設定との衝突、法定の保存の義務、その他。 */
const PRIVACY_ERASURE_BLOCKS = [
  "legal_hold",
  "retention_period",
  "statutory_retention",
  "other",
] as const

/** 利用者が消去できない理由として申し出られる区分。保存期間の衝突は所有する業務が判断する。 */
const declaredBlock = z.strictObject({
  reason_kind: z.enum(["legal_hold", "statutory_retention", "other"]),
  detail: privacyFieldsRules.text(1000),
})

/**
 * 消去の引き渡しの依頼。従業員は会社と従業員台帳の個人データの消去の申請に、問い合わせは問い合わせの消去に渡し、
 * この業務は直接消さない。株主名簿の記載は請求者の人物に結び付いていることを確かめ、名簿に残す義務（会社法121条、
 * 125条）による消せない理由を残す。保全や法定の保存の義務で消せないと分かっているときは `blocked` で理由だけを残す。
 */
const privacyErasureCommandSchema = z.strictObject({
  id: privacyFieldsRules.id,
  request_id: privacyFieldsRules.id,
  target: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("employee"),
      employee_id: privacyFieldsRules.id,
      template_code: privacyFieldsRules.text(100),
    }),
    z.strictObject({
      type: z.literal("inquiry"),
      inquiry_id: privacyFieldsRules.id,
      basis: z.enum(["retention_expired", "individual_number"]),
    }),
    z.strictObject({ type: z.literal("shareholder"), shareholder_id: privacyFieldsRules.id }),
    z.strictObject({
      type: z.literal("other"),
      owner: privacyFieldsRules.text(100),
      description: privacyFieldsRules.text(1000),
    }),
  ]),
  blocked: declaredBlock.nullable(),
})

/** 引き渡しの結果。申請した、消した、消すものが無かった、消せなかった。 */
const privacyErasureOutcomeSchema = z.discriminatedUnion("type", [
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
    detail: privacyFieldsRules.text(1000),
  }),
])

/** 保存する対応の記録。訂正、利用の停止、開示、消去の引き渡しのどれか。 */
const storedPrivacyActionSchema = z.strictObject({
  id: privacyFieldsRules.id,
  expected_revision: z.literal(0),
  request_id: privacyFieldsRules.id,
  action: z.discriminatedUnion("kind", [
    privacyCorrectionActionSchema,
    privacySuspensionActionSchema,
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
export const privacyActionRules = Object.freeze({
  privacyCorrectionTargetSchema,
  privacyCorrectionActionSchema,
  privacySuspensionActionSchema,
  PRIVACY_DISCLOSURE_SOURCES,
  privacyDisclosureReferenceSchema,
  PRIVACY_ERASURE_BLOCKS,
  privacyErasureCommandSchema,
  privacyErasureOutcomeSchema,
  storedPrivacyActionSchema,
})
