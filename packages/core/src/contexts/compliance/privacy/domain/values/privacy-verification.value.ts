import { z } from "zod"
import { privacyFieldsRules } from "@open-base/core/compliance/privacy/lib/privacy-fields-rules"

export type PrivacyVerificationChange = Props

type Props = Readonly<{
  id: string
  expected_revision: 0
  request_id: string
  subject: "requester" | "agent"
  method:
    | "other"
    | "in_person_document"
    | "mailed_document"
    | "registered_account"
    | "registered_phone_callback"
  result: "verified" | "failed"
  verified_at: string
  note: string | null
}>

export class PrivacyVerificationValue {
  readonly id
  readonly expected_revision
  readonly request_id
  readonly subject
  readonly method
  readonly result
  readonly verified_at
  readonly note

  constructor(props: Props) {
    const value = PrivacyVerificationValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.request_id = value.request_id
    this.subject = value.subject
    this.method = value.method
    this.result = value.result
    this.verified_at = value.verified_at
    this.note = value.note
    Object.freeze(this)
  }

  /** 本人確認の対象。請求者本人か代理人。 */
  static readonly PRIVACY_VERIFICATION_SUBJECTS = ["requester", "agent"] as const

  /** 本人確認の方法。対面の書類、郵送の書類、登録済みのアカウント、登録済みの番号への折り返し、その他。 */
  static readonly PRIVACY_VERIFICATION_METHODS = [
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
  static readonly schema = z.strictObject({
    id: privacyFieldsRules.id,
    expected_revision: z.literal(0),
    request_id: privacyFieldsRules.id,
    subject: z.enum(PrivacyVerificationValue.PRIVACY_VERIFICATION_SUBJECTS),
    method: z.enum(PrivacyVerificationValue.PRIVACY_VERIFICATION_METHODS),
    result: z.enum(["verified", "failed"]),
    verified_at: z.iso.datetime({ offset: true }),
    note: privacyFieldsRules.text(1000).nullable(),
  })
}
