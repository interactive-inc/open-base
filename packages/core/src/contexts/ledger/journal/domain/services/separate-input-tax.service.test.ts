import { expect, test } from "vitest"
import { SeparateInputTaxService } from "@open-base/core/ledger/journal/domain/services/separate-input-tax.service"
import { EntryChangeValue } from "@open-base/core/ledger/journal/domain/values/entry-change.value"

const project = "00000000-0000-4000-8000-000000000001"
const [sales, office] = [
  "00000000-0000-4000-8000-00000000000a",
  "00000000-0000-4000-8000-00000000000b",
]

const debit = (amount: number, organization_id: string, project_id?: string) => ({
  side: "debit" as const,
  account_code: "600",
  sub_account_code: null,
  amount_minor: amount,
  role: "amount" as const,
  tax: { category: "standard", taxed_on: "2027-04-01", date_basis: "delivery", transitional: null },
  memo: null,
  organization_id,
  ...(project_id === undefined ? {} : { project_id }),
})

const credit = (amount: number, organization_id: string) => ({
  ...debit(amount, organization_id),
  side: "credit" as const,
  account_code: "200",
  tax: null,
})

const entry = new EntryChangeValue({
  id: "00000000-0000-4000-8000-0000000000ff",
  expected_revision: 0,
  entry_date: "2027-04-01",
  description: "仕入",
  counterparty: null,
  lines: [debit(700, sales, project), debit(400, office), credit(700, sales), credit(400, office)],
  tax: { price_basis: "inclusive", rounding: "floor" },
  source: { context: "purchase", record_id: "1", revision: 1 },
  corrects: null,
  evidence: [],
  status: "draft",
  change: { type: "drafted" },
  reason: "下書き",
})

const separate = (numerator: number) =>
  new SeparateInputTaxService()
    .separateInputTax({
      entry,
      account: "180",
      groups: [{ kind: "taxable", tax_minor: 100, total_minor: 1100, lines: [0, 1] }],
      deductions: [
        { portions: [{ inclusive_minor: 1100, ratio: { numerator, denominator: 10 } }] },
      ],
    })
    .lines.slice(4)
    .map((line) => [line.side, line.account_code, line.amount_minor, line.project_id ?? null])

test("税額を税込の額の比で行に分け、部門ごとの貸借を保って仮払消費税へ移す", () => {
  expect(separate(10)).toEqual([
    ["debit", "180", 63, null],
    ["debit", "180", 37, null],
    ["credit", "600", 63, project],
    ["credit", "600", 37, null],
  ])
})

test("控除できない額は費用に残し、控除が無ければ下書きを変えない", () => {
  expect(separate(7).reduce((sum, line) => sum + Number(line[2]), 0)).toBe(140)
  expect(separate(0)).toEqual([])
})
