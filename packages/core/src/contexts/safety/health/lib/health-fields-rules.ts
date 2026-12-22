import { z } from "zod"

export type HealthDocument = z.infer<typeof healthDocumentSchema>

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const sha256 = z.string().regex(/^[0-9a-f]{64}$/u, "sha256")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/**
 * 健康の記録の原本。Systemの添付の識別子と内容のハッシュで指す。結果の数値、所見、病名は構造化した項目に持たず、
 * 原本にだけ持つ。
 */
const healthDocumentSchema = z.strictObject({
  attachment_id: id,
  sha256: sha256,
})
export const healthFieldsRules = Object.freeze({
  id,
  revision,
  date,
  text,
  distinct,
  healthDocumentSchema,
})
