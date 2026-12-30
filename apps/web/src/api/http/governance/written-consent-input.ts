import { z } from "zod"

const idSchema = z.uuid().lowercase()

const instantSchema = z.iso
  .datetime({ offset: true })
  .refine((value) => value >= "1900-01-01", "date out of range")

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/u)

/** Systemの添付の識別子と、内容のハッシュ。保存のときに、記録する人が預けた添付として確かめて紐付ける。 */
const attachmentSchema = z.strictObject({ attachment_id: idSchema, sha256: sha256Schema })

const text = (max: number) => z.string().trim().min(1).max(max)

/**
 * 決議の省略への意思表示の記録。対象者ごとの同意か、監査役の異議を、届いた日時、書面か電磁的記録か、その書面の添付とともに
 * 残す。追記だけで、一人に一つ。最後の同意が届いた日時を決議の日時とし、一人でも同意していなければ決議にしない。
 */
export const writtenConsentInputSchema = z.strictObject({
  id: idSchema,
  expected_revision: z.literal(0),
  written_resolution_id: idSchema,
  /** 同意した提案の版。 */
  proposal_revision: z.number().int().min(1).max(2147483647),
  /** 対象者か監査役の識別子。 */
  target_id: idSchema,
  /** 意思表示の種類。対象者の同意と、監査役の異議。 */
  kind: z.enum(["consent", "objection"]),
  /** 意思表示が届いた日時。 */
  declared_at: instantSchema,
  form: z.enum(["paper", "electronic"]),
  document: attachmentSchema.nullable(),
  note: text(1000).nullable(),
})
