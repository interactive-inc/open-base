import { z } from "zod"

export const opportunityInputSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  name: z.string().trim().min(1).max(200),
  customer_id: z.uuid().lowercase().nullable(),
  /** 今いる段階。 */
  stage_id: z.uuid().lowercase(),
  /** 進行中の商談では受注か失注になる見込みの日、終わった商談ではその日。 */
  close_on: z.iso.date().nullable(),
  /** 見込みの金額。円の整数。未定なら null。営業目標の見込みは、この額に段階の確度を掛けて数える。 */
  amount_yen: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable().default(null),
  /** 失注の理由。失注の段階のときだけ書ける。 */
  loss_reason: z.string().trim().min(1).optional(),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(3000).optional(),
})
