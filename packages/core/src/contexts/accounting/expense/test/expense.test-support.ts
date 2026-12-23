import { ApplicationError } from "@open-base/core/lib/errors"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { ExpenseChangeValue } from "@open-base/core/accounting/expense/domain/values/expense-change.value"
import type { ExpenseTaxingValue } from "@open-base/core/accounting/expense/domain/values/expense-taxing.value"
import { ExpenseEntity } from "@open-base/core/accounting/expense/domain/entities/expense.entity"

type Fields = ConstructorParameters<typeof ExpenseChangeValue>[0]
type References = Parameters<ExpenseEntity["change"]>[1]
type Payload = NonNullable<ExpenseEntity["approvalPayload"]>
type Evidence = ExpenseChangeValue["evidence"][number]
type ExpenseLine = ExpenseChangeValue["lines"][number]

export const claimant = crypto.randomUUID()
export const employee = crypto.randomUUID()
export const approver = crypto.randomUUID()
export const settler = crypto.randomUUID()
export const today = "2027-04-12"

export function lineOf(amount: number, extra: Partial<ExpenseLine> = {}): ExpenseLine {
  return {
    category: "standard",
    amount_minor: amount,
    stated_tax_minor: null,
    transitional: null,
    ...extra,
  }
}

export function evidenceOf(extra: Partial<Evidence> = {}): Evidence {
  const id = crypto.randomUUID()
  return {
    attachment_id: id,
    sha256: id.replaceAll("-", "").padEnd(64, "0"),
    file_name: "receipt.pdf",
    content_type: "application/pdf",
    byte_size: 100,
    form: "electronic",
    received_on: "2027-04-10",
    ...extra,
  }
}

const RATES: Record<string, { numerator: number; denominator: number; reduced: boolean }> = {
  standard: { numerator: 10, denominator: 100, reduced: false },
  reduced_food: { numerator: 1, denominator: 100, reduced: true },
}

/**
 * 試験用の税額と控除の割合。区分ごとに税率を固定し、税込の額を税率の組ごとに一回だけ割り戻して切り捨てる。
 * 実際の税率と規則の版は消費税の公開操作が決め、ここでは経費の照合だけを試す。
 */
export function taxingOf(
  command: Pick<Fields, "lines" | "spent_on" | "payee">,
  rounding: "floor" | "ceil" | "half_up" = "floor",
): ConstructorParameters<typeof ExpenseTaxingValue>[0] {
  const categories = [...new Set(command.lines.map((line) => line.category))]
  const groups = categories.map((category) => {
    const rate = RATES[category] ?? RATES.standard!
    const indexes = command.lines.flatMap((line, index) =>
      line.category === category ? [index] : [],
    )
    const sum = indexes.reduce(
      (total, index) => total + (command.lines[index]?.amount_minor ?? 0),
      0,
    )
    const exact = (sum * rate.numerator) / (rate.denominator + rate.numerator)
    const tax =
      rounding === "floor"
        ? Math.floor(exact)
        : rounding === "ceil"
          ? Math.ceil(exact)
          : Math.floor(exact + 0.5)
    return {
      kind: "taxable" as const,
      reduced: rate.reduced,
      rate: { numerator: rate.numerator, denominator: rate.denominator },
      rate_percent: rate.numerator,
      national_rate: null,
      consideration_minor: sum - tax,
      tax_minor: tax,
      total_minor: sum,
      lines: indexes,
    }
  })
  const total = (pick: (group: (typeof groups)[number]) => number) =>
    groups.reduce((sum, group) => sum + pick(group), 0)
  const registered = command.payee.registration_number !== null
  return {
    supplier: {
      status: registered ? "registered" : "unregistered",
      registration_number: command.payee.registration_number,
      basis: "receipt",
      profile: null,
    },
    tax: {
      currency: "JPY",
      price_basis: "inclusive",
      rounding,
      groups,
      consideration_minor: total((group) => group.consideration_minor),
      tax_minor: total((group) => group.tax_minor),
      total_minor: total((group) => group.total_minor),
      lines: command.lines.map((line, index) => ({
        index,
        category: line.category,
        taxed_on: command.spent_on,
        date_basis: "delivery",
        transitional: line.transitional,
        rule_version: "2027-04-01",
        rate: RATES[line.category]
          ? {
              numerator: RATES[line.category]!.numerator,
              denominator: RATES[line.category]!.denominator,
            }
          : null,
        reduced: RATES[line.category]?.reduced ?? false,
      })),
      rule_versions: ["2027-04-01"],
    },
    deductions: groups.map((group, index) => ({
      group: index,
      rule_version: "2026-10-01",
      cap_version: registered ? null : "2026-10-01",
      reason: registered ? "registered" : "unregistered",
      portions: [
        {
          inclusive_minor: group.total_minor,
          ratio: registered
            ? { numerator: 1, denominator: 1 }
            : { numerator: 70, denominator: 100 },
        },
      ],
    })),
    tax_period: registered ? null : { starts_on: "2027-04-01", prior_inclusive_minor: 0 },
  }
}

export function draftOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    spent_on: "2027-04-10",
    payee: { name: "Example Cafe", registration_number: "T0000000000000", counterparty: null },
    purpose: "Meeting with a customer",
    account_code: null,
    lines: [lineOf(1100)],
    evidence: [evidenceOf()],
    corrects: null,
    note: null,
    status: "draft",
    change: { type: "drafted" },
    reason: "Claim",
    ...extra,
  }
}

export function contextOf(command: Fields, extra: Partial<References> = {}): References {
  return {
    accountId: claimant,
    employeeId: employee,
    today,
    settles: false,
    approval: null,
    drafting: taxingOf(command),
    corrected: null,
    ...extra,
  }
}

/** 前の版があれば次の版を、無ければ最初の下書きを足す。 */
export function changed(previous: ExpenseEntity | null, fields: Fields, context: References) {
  const command = new ExpenseChangeValue(fields)
  return previous ? previous.change(command, context) : ExpenseEntity.open(command, context)
}

/** 下書きの版を作る。作れなければ例外にする。 */
export function draftEntity(fields: Fields = draftOf()) {
  const entity = changed(null, fields, contextOf(fields))
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity
}

/** 承認の後に取り消した経費。 */
export function voidedEntity() {
  const draft = draftEntity()
  return new ExpenseEntity({
    version: new ExpenseChangeValue({
      ...draft.version,
      expected_revision: 2,
      status: "voided",
      change: { type: "voided", application_number: 9 },
    }),
    claimant: draft.claimant,
    inputs: draft.inputs,
    taxing: draft.taxing,
    preparedBy: draft.preparedBy,
    approval: { application_number: 7, expense_revision: 1 },
    voiding: { application_number: 9, expense_revision: 2 },
    addedEvidence: [],
    reusedAttachmentIds: new Set(),
  })
}

/** 本文を申請した人以外が最後に承認した申請。 */
export function submissionFor(
  body: Payload,
  options: { number?: number; author?: string; decider?: string } = {},
) {
  const author = options.author ?? claimant
  const proposal = {
    number: options.number ?? 7,
    status: "approved",
    lastTaskOutcome: "approved",
    createdByAccountId: author,
    createdAt: new Date("2027-04-12T00:00:00Z"),
    procedureKey: "expense_review",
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
    procedure: "expense_review@1",
    author: options.author ?? claimant,
    submittedAt: "2027-04-11T00:00:00Z",
  })

  if (approval instanceof ApplicationError) {
    throw approval
  }

  return approval
}
