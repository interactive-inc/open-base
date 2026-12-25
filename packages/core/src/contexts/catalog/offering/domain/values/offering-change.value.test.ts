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

test("コードと説明は省け、書くなら空にしない", () => {
  const product = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "商品",
    type: "product",
    status: "active",
  } as const
  expect(new OfferingChangeValue(product).code).toBeUndefined()
  expect(new OfferingChangeValue({ ...product, description: " 一行目\n二行目 " }).description).toBe(
    "一行目\n二行目",
  )
  for (const blank of [{ code: " " }, { description: " " }]) {
    expect(() => new OfferingChangeValue({ ...product, ...blank })).toThrow()
  }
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

/** 一つのプランに料金を並べた商品。 */
const pricedWith = (
  prices: {
    currency: string
    price_list_id?: string
    starts_on: string
    ends_on: string | null
  }[],
  planCount = 1,
) =>
  new OfferingChangeValue({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "商品",
    code: "A",
    type: "product",
    status: "active",
    plans: Array.from({ length: planCount }, () => ({
      id: crypto.randomUUID(),
      name: "基本",
      prices: prices.map((price) => ({ ...price, amount_minor: 1 })),
    })),
  })

/** 一日だけの料金を、1900年から一日ずつ並べる。 */
const daily = (count: number) =>
  Array.from({ length: count }, (_, index) => {
    const on = new Date(Date.UTC(1900, 0, 1 + index)).toISOString().slice(0, 10)

    return { currency: "JPY", starts_on: on, ends_on: on }
  })

test("料金の期間は、並べた順によらず、同じ通貨の重なりと逆の期間だけを拒否する", () => {
  const first = { currency: "JPY", starts_on: "2026-01-01", ends_on: "2026-03-31" }
  const second = { currency: "JPY", starts_on: "2026-04-01", ends_on: null }
  const dollar = { ...first, currency: "USD", ends_on: null }
  expect(pricedWith([second, dollar, first]).plans?.[0]?.prices).toHaveLength(3)
  for (const overlapping of [
    [second, dollar, { ...first, ends_on: "2026-04-01" }],
    [second, dollar, { ...first, ends_on: null }],
    [first, dollar, first],
    [{ ...first, starts_on: "2026-01-10", ends_on: "2026-01-20" }, second, first],
    [{ ...first, ends_on: "2025-12-31" }],
  ]) {
    expect(() => pricedWith(overlapping)).toThrow("invalid or overlapping prices")
  }
})

test("同じ通貨でも価格表が違えば期間は重なってよく、同じ価格表の中の重なりは拒否する", () => {
  const standard = { currency: "JPY", starts_on: "2026-01-01", ends_on: null }
  const [wholesale, retail] = [crypto.randomUUID(), crypto.randomUUID()].map((id) => ({
    ...standard,
    price_list_id: id,
  }))
  const priced = pricedWith([retail!, standard, wholesale!])
  expect(priced.priceListIds).toEqual([retail!.price_list_id, wholesale!.price_list_id])
  expect(pricedWith([standard]).priceListIds).toEqual([])
  for (const again of [standard, wholesale!]) {
    expect(() =>
      pricedWith([retail!, standard, wholesale!, { ...again, starts_on: "2027-01-01" }]),
    ).toThrow("invalid or overlapping prices")
  }
})

test("プランと料金の件数で断らず、重なりは件数が増えても見つける", () => {
  const prices = daily(5000)
  expect(pricedWith(prices).plans?.[0]?.prices).toHaveLength(5000)
  expect(pricedWith(prices.slice(0, 1), 60).plans).toHaveLength(60)
  expect(() => pricedWith([...prices, prices[2500]!])).toThrow("invalid or overlapping prices")
})
