import { ApplicationError } from "@open-base/core/lib/errors"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { InvoiceTaxingValue } from "@open-base/core/accounting/invoice/domain/values/invoice-taxing.value"
import { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import { InvoiceEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"

type Fields = ConstructorParameters<typeof InvoiceChangeValue>[0]
type References = Parameters<InvoiceEntity["change"]>[1]
type Payload = NonNullable<InvoiceEntity["approvalPayload"]>
type InvoiceLine = InvoiceChangeValue["lines"][number]

export const preparer = crypto.randomUUID()
export const approver = crypto.randomUUID()
export const customer = { id: crypto.randomUUID(), revision: 1, name: "Buyer" }

export const issuer = {
  name: "Seller",
  registration_number: "T0000000000000",
  profile: { id: crypto.randomUUID(), revision: 1 },
}

export function lineOf(
  amount: number,
  category = "standard",
  extra: Partial<InvoiceLine> = {},
): InvoiceLine {
  return {
    description: "Service",
    quantity: 1,
    unit_minor: amount,
    discount_minor: 0,
    amount_minor: amount,
    tax: { category, taxed_on: "2027-04-10", date_basis: "delivery", transitional: null },
    order_line: null,
    ...extra,
  }
}

const RATES: Record<string, { numerator: number; denominator: number; reduced: boolean }> = {
  standard: { numerator: 10, denominator: 100, reduced: false },
  reduced_food: { numerator: 8, denominator: 100, reduced: true },
}

/**
 * 試験用の税額。区分ごとに税率を固定し、税率の組ごとに一回だけ切り捨てる。実際の税率と規則の版は
 * 消費税の公開操作が決め、ここでは請求書の照合だけを試す。
 */
export function taxOf(
  lines: readonly InvoiceLine[],
  price_basis: InvoiceChangeValue["price_basis"] = "exclusive",
): ConstructorParameters<typeof InvoiceTaxingValue>[0]["tax"] {
  const categories = [...new Set(lines.map((line) => line.tax.category))]
  const groups = categories.map((category) => {
    const rate = RATES[category] ?? RATES.standard!
    const indexes = lines.flatMap((line, index) => (line.tax.category === category ? [index] : []))
    const sum = indexes.reduce((total, index) => total + (lines[index]?.amount_minor ?? 0), 0)
    const tax =
      price_basis === "exclusive"
        ? Math.floor((sum * rate.numerator) / rate.denominator)
        : Math.floor((sum * rate.numerator) / (rate.denominator + rate.numerator))
    const consideration = price_basis === "exclusive" ? sum : sum - tax
    return {
      kind: "taxable" as const,
      reduced: rate.reduced,
      rate: { numerator: rate.numerator, denominator: rate.denominator },
      rate_percent: rate.numerator,
      national_rate: null,
      consideration_minor: consideration,
      tax_minor: tax,
      total_minor: consideration + tax,
      lines: indexes,
    }
  })
  const total = (pick: (group: (typeof groups)[number]) => number) =>
    groups.reduce((sum, group) => sum + pick(group), 0)
  return {
    currency: "JPY",
    price_basis,
    rounding: "floor",
    groups,
    consideration_minor: total((group) => group.consideration_minor),
    tax_minor: total((group) => group.tax_minor),
    total_minor: total((group) => group.total_minor),
    lines: lines.map((line, index) => ({
      index,
      category: line.tax.category,
      taxed_on: line.tax.taxed_on,
      date_basis: line.tax.date_basis,
      transitional: line.tax.transitional,
      rule_version: "2027-04-01",
      rate: RATES[line.tax.category]
        ? {
            numerator: RATES[line.tax.category]!.numerator,
            denominator: RATES[line.tax.category]!.denominator,
          }
        : null,
      reduced: RATES[line.tax.category]?.reduced ?? false,
    })),
    rule_versions: ["2027-04-01"],
  }
}

export function draftOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "invoice",
    original: null,
    basis: null,
    counterparty: customer,
    contact: null,
    issued_on: "2027-04-10",
    due_on: "2027-05-31",
    price_basis: "exclusive",
    lines: [lineOf(10000)],
    note: null,
    status: "draft",
    change: { type: "drafted" },
    reason: "Bill",
    ...extra,
  }
}

export function contextOf(command: Fields, extra: Partial<References> = {}): References {
  return {
    accountId: preparer,
    approval: null,
    drafting: { issuer, tax: taxOf(command.lines, command.price_basis) },
    original: null,
    order: null,
    ...extra,
  }
}

/** 前の版があれば次の版を、無ければ最初の下書きを足す。 */
export function changed(previous: InvoiceEntity | null, fields: Fields, context: References) {
  const command = new InvoiceChangeValue(fields)
  return previous ? previous.change(command, context) : InvoiceEntity.open(command, context)
}

/** 下書きの版を作る。作れなければ例外にする。 */
export function draftEntity(fields: Fields = draftOf()) {
  const entity = changed(null, fields, contextOf(fields))
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity
}

/** 入力の値が一つの版として成り立つか。 */
export function accepted(fields: Fields) {
  try {
    return new InvoiceChangeValue(fields) instanceof InvoiceChangeValue
  } catch {
    return false
  }
}

/** 本文を作った人以外が最後に承認した申請。 */
export function submissionFor(
  body: Payload,
  options: { number?: number; author?: string; decider?: string } = {},
) {
  const author = options.author ?? preparer
  const proposal = {
    number: options.number ?? 7,
    status: "approved",
    lastTaskOutcome: "approved",
    createdByAccountId: author,
    createdAt: new Date("2027-04-11T00:00:00Z"),
    procedureKey: "invoice_review",
    procedureRevision: 1,
    bodyJson: JSON.stringify(body),
    lastTaskKey: "review",
    lastTaskRound: 1,
  } as unknown as SystemProposalView
  const decider = options.decider ?? approver
  return {
    proposal,
    decisions: [
      {
        taskKey: "review",
        round: 1,
        action: "approve",
        actorAccountId: decider,
        representedAccountId: decider,
      },
    ],
  }
}

/** `submissionFor` の申請を、業務の版へ使える承認として確かめる。 */
export function approvalFor(
  body: Payload,
  options: { number?: number; author?: string; decider?: string } = {},
) {
  const approval = ApprovedSubmission.verify({
    submission: submissionFor(body, options),
    procedure: "invoice_review@1",
    author: options.author ?? preparer,
    submittedAt: "2027-04-10T00:00:00Z",
  })

  if (approval instanceof ApplicationError) {
    throw approval
  }

  return approval
}
