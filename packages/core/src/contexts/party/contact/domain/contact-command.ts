import { z } from "zod"

const text = z.string().trim().min(1).max(200)
const affiliation = z
  .strictObject({
    customer_id: z.uuid(),
    title: text.optional(),
    starts_on: z.iso.date(),
    ends_on: z.iso.date().nullable(),
  })
  .refine(
    (item) => item.ends_on === null || item.starts_on <= item.ends_on,
    "invalid affiliation dates",
  )

export const contactCommandSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().min(0).max(2147483646),
  name: text,
  email: z.email().max(254).optional(),
  phone: z.string().trim().min(1).max(50).optional(),
  affiliations: z
    .array(affiliation)
    .max(100)
    .refine(
      (items) =>
        items.every((a, i) =>
          items
            .slice(i + 1)
            .every(
              (b) =>
                a.customer_id !== b.customer_id ||
                (a.ends_on !== null && a.ends_on < b.starts_on) ||
                (b.ends_on !== null && b.ends_on < a.starts_on),
            ),
        ),
      "overlapping affiliation dates",
    ),
  status: z.enum(["active", "inactive"]),
  reason: z.string().trim().min(1).max(3000),
})
export type ContactCommand = z.infer<typeof contactCommandSchema>
