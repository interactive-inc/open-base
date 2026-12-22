import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const time = z.string().regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/u, "time")

const instant = z.iso.datetime({ offset: true })

const text = (max: number) => z.string().trim().min(1).max(max)

const sha256 = z.string().regex(/^[0-9a-f]{64}$/u)

/** Companyの資源の識別子。役員等の任期（officer）、人物、従業員を指す。 */
const companyId = z.string().regex(/^\S{1,255}$/u)

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, min: number, max: number) =>
  z
    .array(item)
    .min(min)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/** 重ならない値を返す関数で、一覧の中の重なりを拒む。 */
const unique = <T>(values: readonly T[], key: (value: T) => string) =>
  new Set(values.map(key)).size === values.length

/** Systemの添付の識別子と、受け取った内容のハッシュ。添付の実在と内容は確かめずに受け取ったまま残す。 */
const resolutionAttachmentSchema = z.strictObject({
  attachment_id: id,
  sha256: sha256,
})
export const resolutionFieldsRules = Object.freeze({
  id,
  revision,
  date,
  time,
  instant,
  text,
  sha256,
  companyId,
  asGiven,
  distinct,
  unique,
  resolutionAttachmentSchema,
})
