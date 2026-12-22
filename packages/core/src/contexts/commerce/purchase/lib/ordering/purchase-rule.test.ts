import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { PurchaseConditions } from "@open-base/core/commerce/purchase/lib/ordering/purchase-rule"
import { type OrderingFacts } from "@open-base/core/commerce/purchase/lib/ordering/ordering-input-rules"

const order = (ordered_on: string): OrderingFacts => ({
  kind: "service",
  scale: {
    self_capital_yen: 1000,
    self_employees: 5,
    supplier_capital_yen: 1000,
    supplier_employees: 5,
  },
  notice: {
    ordered_on,
    delivery_due_on: "2027-04-02",
    delivery_place: "Office",
    inspects: false,
    inspection_due_on: null,
    payment_due_on: "2027-06-01",
    payment_method: "cash",
    pending: [],
  },
  receipts: [{ received_on: "2027-04-02" }, { received_on: "2027-04-04" }],
})

test("最初の版の施行日前と全委託への適用開始日の前後で判定を切り替える", () => {
  expect(PurchaseConditions.selectRuleVersion("2025-12-31")).toBeNull()
  expect(PurchaseConditions.selectRuleVersion("2026-01-01")?.version).toBe("2026-01-01")
  expect(
    PurchaseConditions.determinePurchaseRule(order("2027-03-31"))?.payment_limit_days,
  ).toBeNull()
  expect(PurchaseConditions.determinePurchaseRule(order("2027-04-01"))?.payment_limit_days).toBe(60)
})

test("再受領しても初回受領日を含めて数え、上限当日までを認める", () => {
  const purchase = order("2027-04-01")
  const rule = PurchaseConditions.determinePurchaseRule(purchase)
  expect(PurchaseConditions.paymentLimitOn(purchase, rule)).toBe("2027-05-31")
  expect(PurchaseConditions.checkPurchaseRule(purchase, rule)).toEqual(
    new ConflictError("purchase_payment_due_exceeds_limit"),
  )
  expect(
    PurchaseConditions.checkPurchaseRule(
      { ...purchase, notice: { ...purchase.notice!, payment_due_on: "2027-05-31" } },
      rule,
    ),
  ).toBeNull()
})
