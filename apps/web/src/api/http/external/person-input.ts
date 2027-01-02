import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { z } from "zod"
import { ExternalLinkValue } from "@open-base/core/lib/validation/external-link.value"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const name = z.string().trim().min(1).max(200)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 外部リンク。種類は小文字の英字と数字を点、下線、ハイフンの一つでつなぎ、意味は解釈しない。同じ組は二度持てない。 */
const links = z
  .array(
    z
      .strictObject({
        kind: z
          .string()
          .max(100)
          .regex(/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/, "invalid link kind"),
        id: z.string().trim().min(1).max(500),
      })
      .overwrite((link) => new ExternalLinkValue(link)),
  )
  .max(50)
  .refine(ExternalLinkValue.areDistinct, "duplicate links")

/** 社外の人物の一つの版。別名と外部リンクを省くと前の版の値を引き継ぎ、空の並びを渡すとすべて外す。 */
export const personInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  name,
  kana: name.nullable(),
  aliases: z
    .array(name)
    .max(20)
    .refine((items) => new Set(items).size === items.length, "duplicate aliases")
    .optional(),
  links: links.optional(),
  status: z.enum(["active", "inactive"]),
  reason,
  /** この版の内容を、何で、いつ確かめたか。省くと確かめていない版になる。前の版からは引き継がない。 */
  verification: sourceVerificationSchema.optional(),
})
