import { z } from "zod"
import { externalLinksSchema } from "@open-base/core/lib/validation/external-link.schema"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const name = z.string().trim().min(1).max(200)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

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
  links: externalLinksSchema.optional(),
  status: z.enum(["active", "inactive"]),
  reason,
})

/** 社外の人物へのメモの一つの版。 */
export const personNoteInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  person_id: id,
  body: z.string().trim().min(1).max(10000),
  status: z.enum(["active", "retracted"]),
  reason,
})
