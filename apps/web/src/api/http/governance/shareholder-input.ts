import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/**
 * 株主名簿の記載。氏名か名称と住所は名簿に書いたとおりに受け取ったまま残す。区分は最初の版から変えず、有効日は前の版
 * より前にしない。社外の人物や組織、従業員とは自動で結び付けず、結び付けは別の記録で人が残す。
 */
export const shareholderInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  /** 株主の区分。個人と法人。個人の氏名と住所は個人の株主の情報を読む権限が無い人には返さない。 */
  kind: z.enum(["individual", "corporation"]),
  /** 株主の氏名か名称。名簿に書いたとおり。 */
  name: asGiven(300),
  /** 株主の住所。名簿に書いたとおり。 */
  address: asGiven(500),
  effective_on: date,
  reason: text(1000),
})
