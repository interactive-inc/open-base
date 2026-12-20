import { z } from "zod"

const name = z.string().trim().min(1).max(200)
export const offeringCommandSchema = z
  .strictObject({
    id: z.uuid(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name,
    code: name,
    type: z.enum(["product", "service"]),
    available_from: z.iso.date().optional(),
    available_through: z.iso.date().optional(),
    plans: z
      .array(
        z.strictObject({
          id: z.uuid(),
          name,
          prices: z
            .array(
              z.strictObject({
                currency: z.string().regex(/^[A-Z]{3}$/),
                amount_minor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
                starts_on: z.iso.date(),
                ends_on: z.iso.date().nullable(),
              }),
            )
            .min(1)
            .max(100)
            .refine(
              (items) =>
                items.every(
                  (a, i) =>
                    (a.ends_on === null || a.starts_on <= a.ends_on) &&
                    items
                      .slice(i + 1)
                      .every(
                        (b) =>
                          a.currency !== b.currency ||
                          (a.ends_on !== null && a.ends_on < b.starts_on) ||
                          (b.ends_on !== null && b.ends_on < a.starts_on),
                      ),
                ),
              "invalid or overlapping prices",
            ),
        }),
      )
      .max(50)
      .refine((plans) => new Set(plans.map((p) => p.id)).size === plans.length, "duplicate plan")
      .optional(),
    status: z.enum(["active", "inactive"]),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(3000).optional(),
  })
  .refine(
    ({ available_from, available_through }) =>
      !available_from || !available_through || available_from <= available_through,
    "invalid availability dates",
  )
export type OfferingCommand = z.infer<typeof offeringCommandSchema>
