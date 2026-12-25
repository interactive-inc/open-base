import { z } from "zod"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"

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

/** 一覧と帳票に一行で出すので、200字まで。 */
const text = z.string().trim().min(1).max(200)

const revision = z.number().int().min(1).max(2147483647)

const money = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

const line = z
  .strictObject({
    offering_id: z.uuid(),
    offering_revision: revision,
    offering_name: text,
    quantity: z.number().int().positive(),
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
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    opportunity_id: z.uuid(),
    customer_id: z.uuid(),
    customer_revision: revision,
    customer_name: text,
    currency: z.string().regex(/^[A-Z]{3}$/),
    valid_through: z.iso.date(),
    lines: z.array(line).min(1),
    total_minor: money,
    terms: z.string().trim().min(1),
    status: z.enum(["draft", "submitted", "withdrawn"]),
    /** 履歴に並べて読む文なので、1000字まで。 */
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

/** 利用者が送る見積の一つの版。総額は明細の合計と一致する。 */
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
    const value = schema.parse(props)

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

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 承認に回す取引の条件。版の番号、状態、理由は含めない。項目の順番も承認した本文と照らす。 */
  get termsJson() {
    return JSON.stringify(omitKeys(this, ["id", "expected_revision", "status", "reason"]))
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: QuotationChangeValue) {
    return sameJson(this, other)
  }
}
