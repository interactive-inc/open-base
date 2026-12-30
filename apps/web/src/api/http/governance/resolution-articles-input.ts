import { z } from "zod"

const idSchema = z.uuid().lowercase()

const revisionSchema = z.number().int().min(0).max(2147483646)

const dateSchema = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/u)

/** Systemの添付の識別子と、内容のハッシュ。保存のときに、記録する人が預けた添付として確かめて紐付ける。 */
const attachmentSchema = z.strictObject({ attachment_id: idSchema, sha256: sha256Schema })

const text = (max: number) => z.string().trim().min(1).max(max)

/**
 * 決議の省略に関する定款の定めの版。取締役会の決議の省略（会社法370条）を定款で定めたかを、有効日と定款の条の参照とともに
 * 版で持つ。有効日は前の版より前にしない。定款の解釈はしない。
 */
export const resolutionArticlesInputSchema = z.strictObject({
  expected_revision: revisionSchema,
  board_written_resolution: z.boolean(),
  effective_on: dateSchema,
  /** 定款の条の参照。第何条など。 */
  article_reference: text(300),
  document: attachmentSchema.nullable(),
  reason: text(1000),
})
