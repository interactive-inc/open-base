import { expect, test } from "vitest"
import { ForecastCashService } from "@open-base/core/accounting/cash/domain/services/forecast-cash.service"

type Props = Parameters<ForecastCashService["execute"]>[0]

const accountOf = (id: string, balance_on: string | null, amount_minor = 0, moved_minor = 0) => ({
  id,
  revision: 1,
  name: id,
  currency: "JPY",
  balance: balance_on ? { id: `${id}-balance`, revision: 1, balance_on, amount_minor } : null,
  moved_minor,
})

const forecast = (props: Partial<Props>) =>
  new ForecastCashService().execute({
    today: "2027-06-15",
    until: "2027-08-31",
    currency: "JPY",
    accounts: [accountOf("main", "2027-06-10", 1000)],
    receivables: [],
    payables: [],
    payablesDueFrom: "2027-04-01",
    ...props,
  })

test("期日を過ぎた請求は入る日が分からないので数えず、期日を過ぎた支払は今日払うものとして数える", () => {
  expect(
    forecast({
      receivables: [
        { due_on: "2027-06-14", outstanding_minor: 5000 },
        { due_on: "2027-06-15", outstanding_minor: 200 },
        { due_on: "2027-07-31", outstanding_minor: 900 },
        { due_on: "2027-07-31", outstanding_minor: -50 },
        { due_on: "2027-09-01", outstanding_minor: 7000 },
      ],
      payables: [
        { installments: [{ due_on: "2027-05-31", amount_minor: 700 }], paid_minor: 0 },
        { installments: [{ due_on: "2027-06-30", amount_minor: 600 }], paid_minor: 0 },
        { installments: [{ due_on: "2027-03-31", amount_minor: 9999 }], paid_minor: 0 },
      ],
    }),
  ).toMatchObject({
    opening_minor: 1000,
    days: [
      { on: "2027-06-15", inflow_minor: 200, outflow_minor: 700, closing_minor: 500 },
      { on: "2027-06-30", inflow_minor: 0, outflow_minor: 600, closing_minor: -100 },
      { on: "2027-07-31", inflow_minor: 900, outflow_minor: 0, closing_minor: 800 },
    ],
    lowest: { on: "2027-06-30", amount_minor: -100 },
    shortfall_on: "2027-06-30",
    overdue: {
      receivables_not_counted: { count: 1, amount_minor: 5000 },
      payables_counted_today: { count: 1, amount_minor: 700 },
    },
    not_counted: { overpaid_invoices: { count: 1, amount_minor: 50 } },
  })
})

test("払った額は分割の早い回から充て、払い終えた回は数えない", () => {
  const installments = [
    { due_on: "2027-08-20", amount_minor: 300 },
    { due_on: "2027-06-20", amount_minor: 300 },
    { due_on: "2027-07-20", amount_minor: 300 },
  ]
  const outflows = (paid_minor: number) =>
    forecast({ payables: [{ installments, paid_minor }] })
      .days.filter((day) => day.outflow_minor > 0)
      .map((day) => [day.on, day.outflow_minor])
  expect(outflows(0)).toEqual([
    ["2027-06-20", 300],
    ["2027-07-20", 300],
    ["2027-08-20", 300],
  ])
  expect(outflows(400)).toEqual([
    ["2027-07-20", 200],
    ["2027-08-20", 300],
  ])
  expect(outflows(900)).toEqual([])
})

test("残高の無い口座は数えずに示し、最も古い残高の日を返す。残高が一つも無ければ額を出さない", () => {
  expect(
    forecast({
      accounts: [
        accountOf("main", "2027-06-10", 1000, -100),
        accountOf("old", "2027-01-31", 50),
        accountOf("new", null),
      ],
    }),
  ).toMatchObject({
    oldest_balance_on: "2027-01-31",
    opening_minor: 950,
    not_counted: { accounts_without_balance: ["new"] },
  })
  expect(
    forecast({
      accounts: [accountOf("new", null)],
      receivables: null,
      payables: [{ installments: [{ due_on: "2027-07-01", amount_minor: 1 }], paid_minor: 0 }],
    }),
  ).toMatchObject({
    opening_minor: null,
    lowest: null,
    shortfall_on: null,
    days: [{ closing_minor: null }, { on: "2027-07-01", outflow_minor: 1, closing_minor: null }],
    sources: { invoices: "not_readable", payment_requests: "counted" },
  })
})
