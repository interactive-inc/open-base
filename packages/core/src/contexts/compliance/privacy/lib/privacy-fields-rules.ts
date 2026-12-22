import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const text = (max: number) => z.string().trim().min(1).max(max)

const reason = text(3000)

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .min(1)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/** 一度に書き出す記録の上限。超えるときは請求を分ける。 */
const MAX_PRIVACY_DISCLOSURE_RECORDS = 1000
export const privacyFieldsRules = Object.freeze({
  id,
  revision,
  date,
  text,
  reason,
  asGiven,
  distinct,
  MAX_PRIVACY_DISCLOSURE_RECORDS,
})
