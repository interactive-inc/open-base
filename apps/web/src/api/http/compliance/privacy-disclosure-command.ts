import { z } from "zod"

const id = z.uuid().lowercase()

/**
 * 開示の書き出しの依頼。書き出す元は、問い合わせ（問い合わせの開示の操作）、この業務の第三者提供と受領の記録、請求者の
 * 人物に結び付いた株主名簿の記載（株主名簿の公開の読み取り）。書き出した記録の識別子と版だけを残し、中身は写さない。
 */
export const privacyDisclosureCommandSchema = z.strictObject({
  id,
  request_id: id,
  sources: z
    .array(z.enum(["inquiry", "provision", "shareholder"]))
    .min(1)
    .max(3)
    .refine((sources) => new Set(sources).size === sources.length, "duplicate"),
})
