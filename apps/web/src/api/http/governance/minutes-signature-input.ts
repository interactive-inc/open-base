import { z } from "zod"

const idSchema = z.uuid().lowercase()

const instantSchema = z.iso.datetime({ offset: true })

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/u)

const text = (max: number) => z.string().trim().min(1).max(max)

/**
 * 議事録の署名の記録。出席した取締役か監査役が、議事録の下書きの版に署名か記名押印か電子署名をしたことを、外で検証した
 * 結果とともに残す。この基盤は署名も検証もせず、検証の結果、検証した者と日時を受け取ったまま残す。検証した書類は、
 * 保存のときに、記録する人が預けた添付として確かめて紐付ける。追記だけで、同じ人の後の記録が前の記録に代わる。
 */
export const minutesSignatureInputSchema = z.strictObject({
  id: idSchema,
  expected_revision: z.literal(0),
  meeting_id: idSchema,
  minutes_revision: z.number().int().min(1).max(2147483647),
  attendee_id: idSchema,
  /** 署名の方法。署名、記名押印、電子署名。電磁的記録の議事録は電子署名（施行規則225条）、書面は署名か記名押印。 */
  method: z.enum(["signature", "name_and_seal", "electronic_signature"]),
  verification: z.strictObject({
    attachment_id: idSchema,
    sha256: sha256Schema,
    /** 外から受け取った検証の結果。 */
    outcome: z.enum(["verified", "failed"]),
    /** 検証した者。電子署名の検証の仕組みの名前か、確かめた人。 */
    verifier: text(200),
    verified_at: instantSchema,
  }),
  note: text(1000).nullable(),
})
