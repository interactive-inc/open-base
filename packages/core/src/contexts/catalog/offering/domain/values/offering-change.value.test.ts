import { expect, test } from "vitest"
import { OfferingChangeValue } from "@open-base/core/catalog/offering/domain/values/offering-change.value"

test("商品名を整え、受け取った料金表と独立した変更内容を保持する", () => {
  const price = { currency: "JPY", amount_minor: 500, starts_on: "2026-01-01", ends_on: null }
  const change = new OfferingChangeValue({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: " 商品 ",
    code: "A",
    type: "product",
    status: "active",
    plans: [{ id: crypto.randomUUID(), name: "基本", prices: [price] }],
  })
  price.amount_minor = 700
  expect(change.name).toBe("商品")
  expect(change.plans?.[0]?.prices[0]?.amount_minor).toBe(500)
  expect(Object.isFrozen(change)).toBe(true)
  expect(Object.isFrozen(change.plans?.[0]?.prices[0])).toBe(true)
})

test("販売開始日より早い終了日を拒否する", () => {
  expect(
    () =>
      new OfferingChangeValue({
        id: crypto.randomUUID(),
        expected_revision: 0,
        name: "商品",
        code: "A",
        type: "product",
        status: "active",
        available_from: "2026-01-02",
        available_through: "2026-01-01",
      }),
  ).toThrow()
})
