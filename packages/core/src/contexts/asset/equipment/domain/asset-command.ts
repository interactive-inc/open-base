import { z } from "zod"

export const assetCommandSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().nonnegative().max(2147483646),
  tag: z.string().regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/),
  kind: z.enum(["equipment", "facility"]),
  name: z.string().trim().min(1).max(200),
  location: z.string().trim().min(1).max(200),
  action: z.enum(["register", "amend", "inspect", "lend", "return", "repair", "restore", "retire"]),
  holder_id: z.uuid().lowercase().nullable(),
  due_on: z.iso.date().nullable(),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(1000).optional(),
})

export type AssetCommand = z.infer<typeof assetCommandSchema>
