import { z } from "zod"

/** 価格表の一つの版。 */
export const priceListInputSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  name: z.string().trim().min(1).max(200),
  /** `inactive` は、新しい見積に使えない価格表。 */
  status: z.enum(["active", "inactive"]),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(1000).optional(),
})
