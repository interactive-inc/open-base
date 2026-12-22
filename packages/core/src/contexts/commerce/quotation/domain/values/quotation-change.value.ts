import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  opportunity_id: string
  customer_id: string
  customer_revision: number
  customer_name: string
  currency: string
  valid_through: string
  lines: {
    offering_id: string
    offering_revision: number
    offering_name: string
    quantity: number
    unit_minor: number
    discount_minor: number
  }[]
  total_minor: number
  terms: string
  status: "draft" | "submitted" | "withdrawn"
  reason: string
}>
export type QuotationCommand = Props

export class QuotationChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly opportunity_id
  readonly customer_id
  readonly customer_revision
  readonly customer_name
  readonly currency
  readonly valid_through
  readonly lines
  readonly total_minor
  readonly terms
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = QuotationChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.opportunity_id = value.opportunity_id
    this.customer_id = value.customer_id
    this.customer_revision = value.customer_revision
    this.customer_name = value.customer_name
    this.currency = value.currency
    this.valid_through = value.valid_through
    this.lines = value.lines
    this.total_minor = value.total_minor
    this.terms = value.terms
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  private static readonly text = z.string().trim().min(1).max(200)
  private static readonly revision = z.number().int().min(1).max(2147483647)
  private static readonly money = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
  private static readonly line = z
    .strictObject({
      offering_id: z.uuid(),
      offering_revision: QuotationChangeValue.revision,
      offering_name: QuotationChangeValue.text,
      quantity: z.number().int().positive().max(1000000),
      unit_minor: QuotationChangeValue.money,
      discount_minor: QuotationChangeValue.money,
    })
    .refine(
      (item) =>
        Number.isSafeInteger(item.quantity * item.unit_minor) &&
        item.quantity * item.unit_minor >= item.discount_minor,
      "invalid line amount",
    )
  static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      name: QuotationChangeValue.text,
      opportunity_id: z.uuid(),
      customer_id: z.uuid(),
      customer_revision: QuotationChangeValue.revision,
      customer_name: QuotationChangeValue.text,
      currency: z.string().regex(/^[A-Z]{3}$/),
      valid_through: z.iso.date(),
      lines: z.array(QuotationChangeValue.line).min(1).max(50),
      total_minor: QuotationChangeValue.money,
      terms: z.string().trim().min(1).max(2000),
      status: z.enum(["draft", "submitted", "withdrawn"]),
      reason: z.string().trim().min(1).max(1000),
    })
    .refine(
      (quote) =>
        quote.lines.reduce(
          (sum, item) => sum + (item.quantity * item.unit_minor - item.discount_minor),
          0,
        ) === quote.total_minor,
      "quotation total mismatch",
    )
}
