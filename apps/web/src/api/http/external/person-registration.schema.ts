import { z } from "zod"
import { ExternalLinkValue } from "@open-base/core/lib/validation/external-link.value"

const name = z.string().trim().min(1).max(200)
const aliases = z
  .array(name)
  .max(20)
  .refine((items) => new Set(items).size === items.length, "duplicate aliases")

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

/** 外部リンクで照合する登録では、照合先を一件以上指定する。 */
export const personRegistrationSchema = z.strictObject({
  name,
  kana: name.nullable().default(null),
  aliases: aliases.default([]),
  links: links.min(1),
  reason: z.string().trim().min(1).max(3000).optional(),
})
