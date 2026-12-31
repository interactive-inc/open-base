import type { BillingInvoice } from "@open-base/core/accounting/billing/domain/values/billing-invoice.value"
import { hasUniqueKeys, omitKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Status = "planned" | "billed" | "cancelled"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  basis: { type: "order" | "project" | "contract"; id: string } | null
  counterparty: { id: string; revision: number; name: string }
  currency: string
  price_basis: "exclusive" | "inclusive"
  total_minor: number
  lines: {
    number: number
    billing_on: string | null
    due_on: string | null
    amount_minor: number
    status: Status
    billed_on: string | null
    reference: string | null
    invoice_id?: string | undefined
  }[]
  change: { type: "planned" | "revised" | "billed" | "reopened" }
  reason: string
}>

const id = z.uuid().lowercase()
/** 一覧に一行で出すので、200字まで。 */
const text = z.string().trim().min(1).max(200)
const minor = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

const schema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    basis: z.strictObject({ type: z.enum(["order", "project", "contract"]), id }).nullable(),
    counterparty: z.strictObject({
      id,
      revision: z.number().int().min(1).max(2147483647),
      name: text,
    }),
    currency: z.string().regex(/^[A-Z]{3}$/),
    price_basis: z.enum(["exclusive", "inclusive"]),
    /** 0 は、請求しないことになった取引を表す。 */
    total_minor: minor,
    lines: z.array(
      z.strictObject({
        number: z.number().int().min(1),
        billing_on: z.iso.date().nullable(),
        due_on: z.iso.date().nullable(),
        amount_minor: minor,
        status: z.enum(["planned", "billed", "cancelled"]),
        billed_on: z.iso.date().nullable(),
        reference: text.nullable(),
        invoice_id: id.optional(),
      }),
    ),
    change: z.strictObject({ type: z.enum(["planned", "revised", "billed", "reopened"]) }),
    /** この版を足した理由。履歴に並べて読むので、1000字まで。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine((plan) => BillingPlanChangeValue.isConsistent(plan), "inconsistent billing plan")

/**
 * 請求の予定の一つの版。いつ、いくら請求するかを、番号の付いた回（`lines`）で持つ。額は通貨の最小の単位で、税抜か税込かは
 * `price_basis` で決まる。`basis` は元の受注、案件、契約で、無ければ null。回は、請求前（planned）、請求済み（billed）、
 * 取り消し（cancelled）のどれかで、請求済みの回だけが、請求した日（`billed_on`）と請求書の番号（`reference`）を持つ。日の決まって
 * いない回は、請求する日（`billing_on`）と支払の期日（`due_on`）を null にする。
 */
export class BillingPlanChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly basis
  readonly counterparty
  readonly currency
  readonly price_basis
  readonly total_minor
  readonly lines
  readonly change
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.basis = value.basis
    this.counterparty = value.counterparty
    this.currency = value.currency
    this.price_basis = value.price_basis
    this.total_minor = value.total_minor
    this.lines = value.lines.toSorted((left, right) => left.number - right.number)
    this.change = value.change
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 取り消していない回の合計。安全な整数を超えることがあるので bigint で返す。 */
  get scheduledTotal() {
    return this.lines
      .filter((line) => line.status !== "cancelled")
      .reduce((sum, line) => sum + BigInt(line.amount_minor), 0n)
  }

  /** 請求済みの回と、その額の通貨と税の扱い。請求済みの回が無ければ null。 */
  get billed() {
    const lines = this.lines.filter((line) => line.status === "billed")

    return lines.length === 0
      ? null
      : { currency: this.currency, price_basis: this.price_basis, lines }
  }

  /** 交付と取消で進める回のほかは、今の版のままとする。 */
  withInvoice(invoice: BillingInvoice) {
    const reopening = invoice.status === "voided"

    const lines = this.lines.map((line) => {
      if (line.number !== invoice.line) {
        return line
      }

      return {
        ...line,
        status: reopening ? ("planned" as const) : ("billed" as const),
        billed_on: reopening ? null : invoice.issuedOn,
        reference: reopening ? null : invoice.number,
        invoice_id: reopening ? undefined : invoice.id,
      }
    })

    return new BillingPlanChangeValue({
      id: this.id,
      expected_revision: this.revision,
      name: this.name,
      basis: this.basis,
      counterparty: this.counterparty,
      currency: this.currency,
      price_basis: this.price_basis,
      total_minor: this.total_minor,
      lines,
      change: { type: reopening ? "reopened" : "billed" },
      reason: reopening ? "請求書の取消" : "請求書の交付",
    })
  }

  /** 請求書が進めた回だけを選ぶ。手作業では結び付きを増やすことも外すこともできない。 */
  get invoicedLines() {
    return this.lines.filter((line) => line.invoice_id !== undefined)
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: BillingPlanChangeValue) {
    return sameJson(this, other)
  }

  /** 元の記録と相手が前の版と同じか。相手の名前と版は、後の版で新しいものに替えられる。 */
  hasSameOrigin(previous: BillingPlanChangeValue) {
    return this.counterparty.id === previous.counterparty.id && sameJson(this.basis, previous.basis)
  }

  /** 相手の名前と版まで前の版と同じか。 */
  hasSameCounterparty(previous: BillingPlanChangeValue) {
    return sameJson(this.counterparty, previous.counterparty)
  }

  /** 前の版の回を、一つも外していないか。 */
  hasLinesOf(previous: BillingPlanChangeValue) {
    const numbers = new Set(this.lines.map((line) => line.number))

    return previous.lines.every((line) => numbers.has(line.number))
  }

  /** 前の版との違いが、いくつかの回を `from` から `to` に進めたことだけか。 */
  isMoveOf(previous: BillingPlanChangeValue, from: Status, to: Status) {
    return (
      sameJson(this.content, previous.content) &&
      !sameJson(this.lines, previous.lines) &&
      this.lines.every((line, index) => {
        const before = previous.lines[index]

        return sameJson(line, before) || (before?.status === from && line.status === to)
      })
    )
  }

  /** 請求した日が、渡した日より後の回があるか。 */
  isBilledAfter(day: string) {
    return this.lines.some((line) => line.billed_on !== null && line.billed_on > day)
  }

  /**
   * 回の番号が重ならず、支払の期日が請求する日より前でなく、請求済みの回だけが請求した日を必ず持つか。請求書の番号は、
   * 請求済みの回だけが持てる。
   */
  static isConsistent(this: void, plan: Pick<Props, "lines">) {
    return (
      hasUniqueKeys(plan.lines, (line) => line.number) &&
      plan.lines.every(
        (line) =>
          (line.billing_on === null || line.due_on === null || line.due_on >= line.billing_on) &&
          (line.status === "billed") === (line.billed_on !== null) &&
          (line.status === "billed" || (line.reference === null && line.invoice_id === undefined)),
      )
    )
  }

  /** 請求したかどうかを除いた内容。 */
  private get content() {
    return {
      ...omitKeys(this, ["expected_revision", "lines", "change", "reason"]),
      lines: this.lines.map((line) =>
        omitKeys(line, ["status", "billed_on", "reference", "invoice_id"]),
      ),
    }
  }
}
