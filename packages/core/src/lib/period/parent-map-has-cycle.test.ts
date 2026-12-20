import { describe, expect, test } from "vitest"
import { parentMapHasCycle } from "@open-base/core/lib/period/parent-map-has-cycle"

describe("parentMapHasCycle", () => {
  test("accepts a tree of any depth", () => {
    const parents = new Map(Array.from({ length: 1000 }, (_, index) => [index + 1, index]))
    expect(parentMapHasCycle(parents)).toBe(false)
  })

  test("finds a self reference and a longer loop", () => {
    expect(parentMapHasCycle(new Map([["a", "a"]]))).toBe(true)
    expect(
      parentMapHasCycle(
        new Map([
          ["a", "b"],
          ["b", "c"],
          ["c", "a"],
          ["d", "a"],
        ]),
      ),
    ).toBe(true)
  })

  test("accepts branches that share an ancestor", () => {
    expect(
      parentMapHasCycle(
        new Map([
          ["b", "a"],
          ["c", "a"],
          ["d", "b"],
          ["e", "b"],
        ]),
      ),
    ).toBe(false)
  })
})
