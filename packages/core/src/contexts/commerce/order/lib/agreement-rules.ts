import { z } from "zod"

export type Agreement = z.infer<typeof schema>

const text = z.string().trim().min(1).max(200)

const revision = z.number().int().min(1).max(2147483647)

const money = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

const line = z
  .strictObject({
    offering_id: z.uuid(),
    offering_revision: revision,
    offering_name: text,
    quantity: z.number().int().positive().max(1000000),
    unit_minor: money,
    discount_minor: money,
  })
  .refine(
    (item) =>
      Number.isSafeInteger(item.quantity * item.unit_minor) &&
      item.quantity * item.unit_minor >= item.discount_minor,
    "invalid line amount",
  )

const schema = z
  .strictObject({
    name: text,
    opportunity_id: z.uuid(),
    customer_id: z.uuid(),
    customer_revision: revision,
    customer_name: text,
    currency: z.string().regex(/^[A-Z]{3}$/),
    valid_through: z.iso.date(),
    lines: z.array(line).min(1).max(50),
    total_minor: money,
    terms: z.string().trim().min(1).max(2000),
  })
  .refine(
    (quote) =>
      quote.lines.reduce(
        (sum, item) => sum + (item.quantity * item.unit_minor - item.discount_minor),
        0,
      ) === quote.total_minor,
    "agreement total mismatch",
  )
export const agreementRules = Object.freeze({ schema })
