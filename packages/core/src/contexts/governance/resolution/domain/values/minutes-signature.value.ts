import { z } from "zod"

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

/**
 * 議事録の署名の記録。出席した取締役か監査役が、議事録の下書きの版に署名か記名押印か電子署名をしたことを、外で検証した
 * 結果とともに残す。この基盤は署名も検証もせず、検証の結果、検証した者と日時を受け取ったまま残す。検証した書類は、
 * 保存のときに、記録する人が預けた添付として確かめて紐付ける。追記だけで、同じ人の後の記録が前の記録に代わる。
 */
export class MinutesSignatureValue {
  private static readonly schema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.literal(0),
    meeting_id: z.uuid().lowercase(),
    minutes_revision: z.number().int().min(1).max(2147483647),
    attendee_id: z.uuid().lowercase(),
    /** 署名の方法。署名、記名押印、電子署名。電磁的記録の議事録は電子署名（施行規則225条）、書面は署名か記名押印。 */
    method: z.enum(["signature", "name_and_seal", "electronic_signature"]),
    verification: z.strictObject({
      attachment_id: z.uuid().lowercase(),
      sha256: z.string().regex(/^[0-9a-f]{64}$/u),
      /** 外から受け取った検証の結果。 */
      outcome: z.enum(["verified", "failed"]),
      /** 検証した者。電子署名の検証の仕組みの名前か、確かめた人。 */
      verifier: z.string().trim().min(1).max(200),
      verified_at: z.iso.datetime({ offset: true }),
    }),
    note: z.string().trim().min(1).max(1000).nullable(),
  })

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

  /** 検証の済んだ署名か。 */
  get isVerified() {
    return this.verification.outcome === "verified"
  }

  /** 議事録の形で使える方法か。電磁的記録は電子署名（施行規則225条）、書面は署名か記名押印（会社法369条3項）。 */
  fitsForm(form: "paper" | "electronic") {
    return (form === "electronic") === (this.method === "electronic_signature")
  }
}
