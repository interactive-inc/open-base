import { expect, test } from "vitest"
import { omitKeys, sameJson } from "@open-base/core/lib/object/utils"

test("指定のキーだけを除いて、残したキーの順序と値を保つ", () => {
  const retained = Symbol("retained")
  const detail = { id: "item" }
  const record = Object.freeze({ id: 1, derived: 2, detail, version: 3, [retained]: true })
  const result = omitKeys(record, ["derived", "version"])
  expect(Object.keys(result)).toEqual(["id", "detail"])
  expect(result.detail).toBe(detail)
  expect(result[retained]).toBe(true)
  expect(record.derived).toBe(2)
})

test("除外するキーがなくても別のオブジェクトを返す", () => {
  const record = { id: 1 }
  expect(omitKeys(record, [])).not.toBe(record)
})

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
