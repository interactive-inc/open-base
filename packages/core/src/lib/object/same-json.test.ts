import { expect, test } from "vitest"
import { sameJson } from "@open-base/core/lib/object/same-json"

test("再送の比較は入れ子でもキーの順序を無視し、値と配列の順序を区別する", () => {
  const first = {
    items: [
      { id: 1, amount: 20 },
      { id: 2, amount: 30 },
    ],
    reason: null,
  }
  expect(
    sameJson(first, {
      reason: null,
      items: [
        { amount: 20, id: 1 },
        { amount: 30, id: 2 },
      ],
    }),
  ).toBe(true)
  expect(sameJson(first, { ...first, items: first.items.toReversed() })).toBe(false)
  expect(sameJson(first, { items: first.items })).toBe(false)
  expect(sameJson(first, { ...first, reason: "" })).toBe(false)
  expect(sameJson({ ["__proto__"]: 1 }, {})).toBe(false)
})
