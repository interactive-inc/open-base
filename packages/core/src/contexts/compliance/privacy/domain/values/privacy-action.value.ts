import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

/** 一度に書き出す記録の上限。超えるときは請求を分ける。 */
const MAX_DISCLOSURE_RECORDS = 1000

const id = z.uuid().lowercase()
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = (max: number) => z.string().trim().min(1).max(max)
/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .min(1)
    .max(max)
    .refine((values) => hasUniqueKeys(values, (value) => JSON.stringify(value)), "duplicate")

/**
 * 訂正の参照。訂正は所有する業務の操作で行い、ここには訂正した版を指す参照だけを残す。社外の人物の版、従業員の版、
 * 問い合わせの訂正の経過、それ以外の業務（所有者と参照を文字で持つ）。
 */
const privacyCorrectionTargetSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("person"),
    person_id: id,
    revision: z.number().int().positive(),
  }),
  z.strictObject({
    type: z.literal("employee"),
    employee_id: z.string().regex(/^\S{1,128}$/),
    revision: z.number().int().positive(),
  }),
  z.strictObject({
    type: z.literal("inquiry_entry"),
    inquiry_id: id,
    entry_id: id,
  }),
  z.strictObject({
    type: z.literal("other"),
    owner: text(100),
    reference: text(500),
  }),
])

/**
 * 請求に応じて行ったことの記録のうち、利用者が直接書くもの。訂正の参照と、利用や第三者への提供を止めた範囲。
 * 開示と消去の記録は、書き出しと引き渡しの操作が作る。
 */
const privacyCorrectionActionSchema = z.strictObject({
  kind: z.literal("correction"),
  target: privacyCorrectionTargetSchema,
  description: text(3000),
})

const privacySuspensionActionSchema = z.strictObject({
  kind: z.literal("suspension"),
  scope: z.enum(["use", "third_party_provision"]),
  categories: distinct(
    z.enum([
      "identity",
      "contact",
      "employment",
      "inquiry",
      "transaction",
      "provision_record",
      "other",
    ]),
    7,
  ),
  description: text(3000),
  effective_on: date,
})

/** 書き出した元ごとの参照。見えなかった記録は件数だけを持つ。 */
const disclosureReferenceSchema = z.strictObject({
  source: z.enum(["inquiry", "provision", "shareholder"]),
  records: z
    .array(z.strictObject({ id, revision: z.number().int().positive() }))
    .max(MAX_DISCLOSURE_RECORDS),
  withheld: z.number().int().min(0),
})

/**
 * 消去の引き渡し先。従業員は会社と従業員台帳の個人データの消去の申請に、問い合わせは問い合わせの消去に渡し、この業務は
 * 直接消さない。株主名簿の記載は、名簿に残す義務（会社法121条、125条）による消せない理由を残す。
 */
const erasureTargetSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("employee"),
    employee_id: z.string().regex(/^\S{1,128}$/),
    template_code: text(100),
  }),
  z.strictObject({
    type: z.literal("inquiry"),
    inquiry_id: id,
    basis: z.enum(["retention_expired", "individual_number", "requester_request"]),
  }),
  z.strictObject({
    type: z.literal("health"),
    employee_id: z.string().regex(/^\S{1,128}$/),
    preservation: z.enum(["clear", "held"]),
    preservation_reference: z.uuid(),
    application_number: z.number().int().positive().nullable(),
  }),
  z.strictObject({ type: z.literal("shareholder"), shareholder_id: id }),
  z.strictObject({
    type: z.literal("other"),
    owner: text(100),
    description: text(1000),
  }),
])

/** 引き渡しの結果。申請した、消した、消すものが無かった、消せなかった。 */
const erasureOutcomeSchema = z.discriminatedUnion("type", [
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
    reason_kind: z.enum(["legal_hold", "retention_period", "statutory_retention", "other"]),
    detail: text(1000),
  }),
])

/** 請求への対応の記録。訂正、利用の停止、開示、消去の引き渡しのどれか。 */
const schema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  request_id: id,
  action: z.discriminatedUnion("kind", [
    privacyCorrectionActionSchema,
    privacySuspensionActionSchema,
    z.strictObject({
      kind: z.literal("disclosure"),
      references: z.array(disclosureReferenceSchema).min(1).max(3),
    }),
    z.strictObject({
      kind: z.literal("erasure"),
      counts: z
        .strictObject({
          erased: z.number().int().nonnegative(),
          retained: z.number().int().nonnegative(),
          retained_until: z.iso.date().nullable(),
        })
        .optional(),
      target: erasureTargetSchema,
      outcome: erasureOutcomeSchema,
    }),
  ]),
})

type Props = Readonly<z.infer<typeof schema>>

/** 請求に応じて行ったことの一件の内容。他の業務の記録は識別子と版で指し、中身は写さない。 */
export class PrivacyActionValue {
  /** 一度に書き出す記録の上限。書き出す元はこの数を超えて読まない。 */
  static readonly MAX_DISCLOSURE_RECORDS = MAX_DISCLOSURE_RECORDS

  readonly id
  readonly expected_revision
  readonly request_id
  readonly action

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.request_id = value.request_id
    this.action = value.action
    Object.freeze(this)
  }
}
