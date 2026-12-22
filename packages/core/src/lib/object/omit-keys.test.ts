import { expect, test } from "vitest"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"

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
