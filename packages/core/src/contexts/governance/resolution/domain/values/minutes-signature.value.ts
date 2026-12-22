import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"

export type MinutesSignatureCommand = Props

type Props = Readonly<{
  id: string
  expected_revision: 0
  meeting_id: string
  minutes_revision: number
  attendee_id: string
  method: "signature" | "name_and_seal" | "electronic_signature"
  verification: {
    attachment_id: string
    sha256: string
    outcome: "verified" | "failed"
    verifier: string
    verified_at: string
  }
  note: string | null
}>

export class MinutesSignatureValue {
  readonly id
  readonly expected_revision
  readonly meeting_id
  readonly minutes_revision
  readonly attendee_id
  readonly method
  readonly verification
  readonly note

  constructor(props: Props) {
    const value = MinutesSignatureValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.meeting_id = value.meeting_id
    this.minutes_revision = value.minutes_revision
    this.attendee_id = value.attendee_id
    this.method = value.method
    this.verification = value.verification
    this.note = value.note
    Object.freeze(this)
  }

  /** 署名の方法。署名、記名押印、電子署名。電磁的記録の議事録は電子署名（施行規則225条）、書面は署名か記名押印。 */
  static readonly SIGNATURE_METHODS = [
    "signature",
    "name_and_seal",
    "electronic_signature",
  ] as const

  /** 外から受け取った検証の結果。 */
  static readonly SIGNATURE_OUTCOMES = ["verified", "failed"] as const

  /**
   * 議事録の署名の記録。出席した取締役か監査役が、議事録の下書きの版に署名か記名押印か電子署名をしたことを、外で検証した
   * 結果とともに残す。この基盤は署名も検証もせず、添付の識別子、ハッシュ、検証の結果、検証した者と日時を受け取ったまま
   * 残す。追記だけで、同じ人の後の記録が前の記録に代わる。
   */
  static readonly schema = z.strictObject({
    id: resolutionFieldsRules.id,
    expected_revision: z.literal(0),
    meeting_id: resolutionFieldsRules.id,
    minutes_revision: z.number().int().min(1).max(2147483647),
    attendee_id: resolutionFieldsRules.id,
    method: z.enum(MinutesSignatureValue.SIGNATURE_METHODS),
    verification: z.strictObject({
      attachment_id: resolutionFieldsRules.id,
      sha256: resolutionFieldsRules.sha256,
      outcome: z.enum(MinutesSignatureValue.SIGNATURE_OUTCOMES),
      /** 検証した者。電子署名の検証の仕組みの名前か、確かめた人。 */
      verifier: resolutionFieldsRules.text(200),
      verified_at: resolutionFieldsRules.instant,
    }),
    note: resolutionFieldsRules.text(1000).nullable(),
  })
}
