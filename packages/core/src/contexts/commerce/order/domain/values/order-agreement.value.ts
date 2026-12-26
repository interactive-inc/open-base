import { z } from "zod"

type Props = Readonly<{
  name: string
  number?: string | undefined
  opportunity_id: string
  customer_id: string
  customer_revision: number
  customer_name: string
  recipient_person_id?: string | undefined
  currency: string
  price_list_id?: string | undefined
  issued_on?: string | undefined
  valid_through: string
  term_months?: number | undefined
  lines: {
    offering_id: string
    offering_revision: number
    offering_name: string
    plan_id?: string | undefined
    quantity: number
    list_unit_minor?: number | undefined
    unit_minor: number
    discount_minor: number
  }[]
  total_minor: number
  discount_reason?: string | undefined
  terms: string
}>

/** 一覧と帳票に一行で出すので、200字まで。 */
const text = z.string().trim().min(1).max(200)

const revision = z.number().int().min(1).max(2147483647)

const money = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

const line = z
  .strictObject({
    offering_id: z.uuid(),
    offering_revision: revision,
    offering_name: text,
    plan_id: z.uuid().optional(),
    quantity: z.number().int().positive(),
    list_unit_minor: money.optional(),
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
    number: text.optional(),
    opportunity_id: z.uuid(),
    customer_id: z.uuid(),
    customer_revision: revision,
    customer_name: text,
    recipient_person_id: z.uuid().optional(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    price_list_id: z.uuid().optional(),
    issued_on: z.iso.date().optional(),
    valid_through: z.iso.date(),
    term_months: z.number().int().min(1).optional(),
    lines: z.array(line).min(1),
    total_minor: money,
    discount_reason: z.string().trim().min(1).optional(),
    terms: z.string().trim().min(1),
  })
  .refine(
    (quote) =>
      quote.lines.reduce(
        (sum, item) => sum + (item.quantity * item.unit_minor - item.discount_minor),
        0,
      ) === quote.total_minor,
    "agreement total mismatch",
  )

/**
 * 受注で合意した取引の条件。承認を受けた見積から写し、取り消しても変えない。総額は明細の合計と一致する。見積の条件と同じ
 * 項目を持ち、知らない項目は断る。見積に項目を足すときは、ここにも足す。
 */
export class OrderAgreementValue {
  readonly name
  readonly number
  readonly opportunity_id
  readonly customer_id
  readonly customer_revision
  readonly customer_name
  readonly recipient_person_id
  readonly currency
  readonly price_list_id
  readonly issued_on
  readonly valid_through
  readonly term_months
  readonly lines
  readonly total_minor
  readonly discount_reason
  readonly terms

  constructor(props: Props) {
    const value = schema.parse(props)

    this.name = value.name
    this.number = value.number
    this.opportunity_id = value.opportunity_id
    this.customer_id = value.customer_id
    this.customer_revision = value.customer_revision
    this.customer_name = value.customer_name
    this.recipient_person_id = value.recipient_person_id
    this.currency = value.currency
    this.price_list_id = value.price_list_id
    this.issued_on = value.issued_on
    this.valid_through = value.valid_through
    this.term_months = value.term_months
    this.lines = value.lines
    this.total_minor = value.total_minor
    this.discount_reason = value.discount_reason
    this.terms = value.terms
    Object.freeze(this)
  }

  /** 値引きが無く、どの明細の単価も、値引きの前の単価以上か。値引きの前の単価を書いていない明細があれば false。 */
  get isAtListPrice() {
    return this.lines.every(
      (item) =>
        item.discount_minor === 0 &&
        item.list_unit_minor !== undefined &&
        item.unit_minor >= item.list_unit_minor,
    )
  }
}
