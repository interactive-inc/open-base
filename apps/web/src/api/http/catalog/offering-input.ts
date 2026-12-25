import { OfferingChangeValue } from "@open-base/core/catalog/offering/domain/values/offering-change.value"
import { z } from "zod"

const offeringName = z.string().trim().min(1).max(200)
export const offeringInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: offeringName,
    /** 会社が付ける商品コード。付けないなら省く。 */
    code: offeringName.optional(),
    description: z.string().trim().min(1).optional(),
    type: z.enum(["product", "service"]),
    available_from: z.iso.date().optional(),
    available_through: z.iso.date().optional(),
    plans: z
      .array(
        z.strictObject({
          id: z.uuid().lowercase(),
          name: offeringName,
          prices: z
            .array(
              z.strictObject({
                currency: z.string().regex(/^[A-Z]{3}$/),
                /** 価格表。省くと標準価格になる。 */
                price_list_id: z.uuid().lowercase().optional(),
                amount_minor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
                starts_on: z.iso.date(),
                ends_on: z.iso.date().nullable(),
              }),
            )
            .min(1)
            .refine(OfferingChangeValue.hasSeparatePeriods, "invalid or overlapping prices"),
        }),
      )
      .refine((plans) => new Set(plans.map((p) => p.id)).size === plans.length, "duplicate plan")
      .optional(),
    status: z.enum(["active", "inactive"]),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(3000).optional(),
  })
  .refine(
    (item) =>
      !item.available_from ||
      !item.available_through ||
      item.available_from <= item.available_through,
    "invalid availability dates",
  )
