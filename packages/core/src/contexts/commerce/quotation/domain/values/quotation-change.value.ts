import { z } from "zod"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  /** 会社が見積書に付ける番号。付けないなら省く。 */
  number?: string | undefined
  opportunity_id: string
  customer_id: string
  customer_revision: number
  customer_name: string
  /** 宛先の、社外の人物。 */
  recipient_person_id?: string | undefined
  currency: string
  /** 使った価格表。標準価格を使ったなら省く。 */
  price_list_id?: string | undefined
  /** 見積書に書く日付。 */
  issued_on?: string | undefined
  valid_through: string
  /** 見積もった内容の契約の期間。月の数。 */
  term_months?: number | undefined
  lines: {
    offering_id: string
    offering_revision: number
    offering_name: string
    plan_id?: string | undefined
    quantity: number
    /** 商品の料金から写した、値引きの前の単価。承認する人が、提示する単価と比べる。 */
    list_unit_minor?: number | undefined
    unit_minor: number
    discount_minor: number
  }[]
  total_minor: number
  /** 値引きの理由。承認する人が読む。 */
  discount_reason?: string | undefined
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
    plan_id: z.uuid().optional(),
    quantity: z.number().int().positive(),
    list_unit_minor: money.optional(),
    unit_minor: money,
    discount_minor: money,
  })
  .refine(
    (item) => item.list_unit_minor === undefined || item.plan_id !== undefined,
    "a list price needs a plan",
  )
  .refine(
    (item) =>
      Number.isSafeInteger(item.quantity * item.unit_minor) &&
      item.quantity * item.unit_minor >= item.discount_minor,
    "invalid line amount",
  )

/**
 * 後から足した項目は、空の値で補わずに省いたままにする。補うと、提出済みの見積から作り直す本文が、承認に回した文字列と
 * 合わなくなる。
 */
const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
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
  .refine(
    (quote) => quote.issued_on === undefined || quote.issued_on <= quote.valid_through,
    "issued after the end of validity",
  )

/** 利用者が送る見積の一つの版。総額は明細の合計と一致し、見積日は有効期限より後にならない。 */
export class QuotationChangeValue {
  readonly id
  readonly expected_revision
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
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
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
