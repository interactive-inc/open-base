import { expect, test } from "vitest"
import { ProjectProfitService } from "@open-base/core/profitability/profitability/domain/services/project-profit.service"

type Props = Parameters<ProjectProfitService["calculate"]>[0]

const calculate = (props: Partial<Props>) =>
  new ProjectProfitService().calculate({
    project: { id: "project", quantity: null },
    orderLine: null,
    revenues: [],
    invoices: [],
    purchases: [],
    expenses: null,
    efforts: [],
    rates: [],
    ...props,
  })

const line = { currency: "JPY", quantity: 3, amount_minor: 1000 }

const schedule = {
  basis_type: "order" as const,
  currency: "JPY",
  price_basis: "exclusive" as const,
  total_minor: 1000,
  recorded_minor: 500,
}

test("明細の一部を引き受けた案件は、受注と明細の計上の額を数量の比で分け、案件の計上は分けない", () => {
  const project = { id: "project", quantity: 1 }
  expect(calculate({ project, orderLine: line, revenues: [schedule] })).toMatchObject({
    revenue: { contracted_minor: 333, scheduled_minor: 333, recorded_minor: 166 },
    forecast_profit_minor: 333,
    actual_profit_minor: 166,
  })
  expect(
    calculate({ project, orderLine: line, revenues: [{ ...schedule, basis_type: "project" }] }),
  ).toMatchObject({ revenue: { scheduled_minor: 1000, recorded_minor: 500 } })
})

test("売上の計上が無ければ交付した請求書を実績にし、計上と二重に数えず、特定できない返還では答えない", () => {
  const project = { id: "project", quantity: 1 }
  const invoice = {
    basis_type: "order" as const,
    price_basis: "exclusive" as const,
    amount_minor: 900,
    returned_minor: 300,
  }
  expect(calculate({ project, orderLine: line, invoices: [invoice] })).toMatchObject({
    revenue: { recorded_minor: null, invoiced_minor: 200, actual_source: "invoice" },
    actual_profit_minor: 200,
    unavailable: [],
  })
  const own = { ...invoice, basis_type: "project" as const }
  expect(calculate({ project, invoices: [own] })).toMatchObject({
    forecast_profit_minor: null,
    actual_profit_minor: 600,
    unavailable: ["revenue_missing"],
  })
  expect(
    calculate({ project, orderLine: line, invoices: [invoice], revenues: [schedule] }),
  ).toMatchObject({ revenue: { actual_source: "schedule" }, actual_profit_minor: 166 })
  expect(
    calculate({ orderLine: line, invoices: [{ ...invoice, returned_minor: null }] }),
  ).toMatchObject({ actual_profit_minor: null, unavailable: ["invoice_return_unallocated"] })
  expect(calculate({ orderLine: line })).toMatchObject({
    actual_profit_minor: null,
    unavailable: ["actual_revenue_missing"],
  })
})

test("工数の原価は案件の単価、共通の単価の順に作業日に効くものを選び、合計に一度だけ切り捨てる", () => {
  const rates = [
    { project_id: null, hourly_yen: 1000, effective_on: "2026-04-01" },
    { project_id: null, hourly_yen: 2000, effective_on: "2026-05-01" },
    { project_id: "project", hourly_yen: 5000, effective_on: "2026-06-01" },
    { project_id: "other", hourly_yen: 9999, effective_on: "2026-04-01" },
  ]
  expect(
    calculate({
      rates,
      efforts: [
        { worked_on: "2026-04-30", minutes: 1 },
        { worked_on: "2026-05-01", minutes: 1 },
        { worked_on: "2026-06-01", minutes: 60 },
      ],
    }).costs.labor,
  ).toEqual({ minutes: 62, unrated_minutes: 0, amount_minor: 5050 })
  expect(
    calculate({ rates, efforts: [{ worked_on: "2026-03-31", minutes: 30 }], orderLine: line }),
  ).toMatchObject({
    costs: { labor: { unrated_minutes: 30, amount_minor: null } },
    forecast_profit_minor: null,
    unavailable: ["labor_rate_missing", "actual_revenue_missing"],
  })
})

test("外貨の記録があれば利益を出さず、税抜の売上から税込の経費を引くときは知らせる", () => {
  const purchase = { requested_minor: 1, ordered_minor: 2, accepted_minor: 1 }
  expect(
    calculate({ orderLine: line, purchases: [{ ...purchase, currency: "USD" }] }),
  ).toMatchObject({
    costs: { purchases: { ordered_minor: 0 } },
    forecast_profit_minor: null,
    unavailable: ["foreign_currency", "actual_revenue_missing"],
  })
  const expenses = { approved_minor: 100, draft_minor: 0 }
  expect(calculate({ revenues: [schedule], expenses }).mixes_price_basis).toBe(true)
  expect(calculate({ revenues: [schedule] }).mixes_price_basis).toBe(false)
  expect(calculate({ expenses })).toMatchObject({
    forecast_profit_minor: null,
    unavailable: ["revenue_missing"],
  })
})
