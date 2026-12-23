import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 倉庫や棚などの置き場の一つの版。 */
export const inventoryLocationInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  name: text(200),
  code: text(50).nullable(),
  status: z.enum(["active", "closed"]),
  effective_on: date,
  /** 理由。省ける。書いたときは版に残す。 */
  reason: text(1000).optional(),
})
