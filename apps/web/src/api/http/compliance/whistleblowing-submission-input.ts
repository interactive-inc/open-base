import { z } from "zod"

const id = z.uuid().lowercase()

const text = (max: number) => z.string().trim().min(1).max(max)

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
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/** 通報と相談の受け付け。送った人のアカウント、主体、セッション、IPアドレスは受け取らない。 */
export const whistleblowingSubmissionInputSchema = z.strictObject({
  kind: z.enum([
    "public_interest",
    "power_harassment",
    "sexual_harassment",
    "maternity_harassment",
    "customer_harassment",
    "other",
  ]),
  identity: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("anonymous") }),
    z.strictObject({
      type: z.literal("named"),
      name: asGiven(200),
      contact: asGiven(500),
    }),
  ]),
  relationship: z
    .enum(["employee", "former_employee", "officer", "freelancer", "former_freelancer", "other"])
    .nullable(),
  subject: text(200),
  body: asGiven(10000),
  personnel_action_ids: distinct(id, 10),
  /** 要配慮個人情報を含めて送ることへの通報者の同意。 */
  sensitive_information_consent: z.boolean(),
})
