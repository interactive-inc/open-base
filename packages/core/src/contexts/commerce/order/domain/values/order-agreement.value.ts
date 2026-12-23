import { z } from "zod"

type Props = Readonly<{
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
}>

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

/** 受注で合意した取引の条件。承認を受けた見積から写し、取り消しても変えない。総額は明細の合計と一致する。 */
export class OrderAgreementValue {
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

  constructor(props: Props) {
    const value = schema.parse(props)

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
    Object.freeze(this)
  }
}
