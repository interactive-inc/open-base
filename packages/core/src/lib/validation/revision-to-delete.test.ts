import { expect, test } from "vitest"
import { RevisionToDelete } from "./revision-to-delete"

const id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
test("削除対象は小文字の識別子と有効な版に固定する", () => {
  for (const revision of [1, 2147483647]) {
    const target = new RevisionToDelete({ id, expected_revision: revision })
    expect(target).toEqual({ id, expected_revision: revision })
    expect(Object.isFrozen(target)).toBe(true)
  }
  expect(() => new RevisionToDelete({ id: id.toUpperCase(), expected_revision: 1 })).toThrow()
  for (const revision of [0, -1, 1.5, 2147483648, NaN]) {
    expect(() => new RevisionToDelete({ id, expected_revision: revision })).toThrow()
  }
  expect(() => new RevisionToDelete({ id: "x", expected_revision: 1 })).toThrow()
})

test("削除対象に余分な指定があれば受け付けない", () => {
  const input = { id, expected_revision: 1, force: true }
  expect(() => new RevisionToDelete(input)).toThrow()
})
