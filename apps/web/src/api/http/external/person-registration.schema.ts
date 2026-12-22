import { z } from "zod"
import { externalLinksSchema } from "@open-base/core/lib/validation/external-link.schema"

const name = z.string().trim().min(1).max(200)
const aliases = z
  .array(name)
  .max(20)
  .refine((items) => new Set(items).size === items.length, "duplicate aliases")

/** 外部リンクで照合する登録では、照合先を一件以上指定する。 */
export const personRegistrationSchema = z.strictObject({
  name,
  kana: name.nullable().default(null),
  aliases: aliases.default([]),
  links: externalLinksSchema.min(1),
  reason: z.string().trim().min(1).max(3000).optional(),
})
