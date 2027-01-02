import { expect, test } from "vitest"
import { OfferingProfitService } from "@open-base/core/profitability/profitability/domain/services/offering-profit.service"

const service = new OfferingProfitService()
const orders = [{ currency: "JPY", quantity: 3, amount_minor: 1000 }]

test("受注した数量に出庫の平均の原価を掛け、円未満を切り捨てる", () => {
  expect(
    service.calculate({ orders, issues: { quantity: 7, amount_yen: 1000, unavailable: null } }),
  ).toMatchObject({ cost_minor: 428, gross_profit_minor: 572, unavailable: [] })
})

test("外貨の受注、評価できない在庫、出庫の無い商品では、粗利を出さずに理由を返す", () => {
  const issues = { quantity: 7, amount_yen: 1000, unavailable: null }
  expect(
    service.calculate({ orders: [...orders, { ...orders[0]!, currency: "USD" }], issues }),
  ).toMatchObject({ gross_profit_minor: null, unavailable: ["foreign_currency"] })
  expect(
    service.calculate({
      orders,
      issues: { quantity: 0, amount_yen: null, unavailable: "inventory_cost_missing" },
    }),
  ).toMatchObject({ gross_profit_minor: null, unavailable: ["inventory_cost_missing"] })
  expect(service.calculate({ orders, issues: null })).toMatchObject({
    gross_profit_minor: null,
    unavailable: ["inventory_issue_missing"],
  })
})
