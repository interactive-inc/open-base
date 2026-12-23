import { describe, expect, test } from "vitest"
import { ManagementGraphValue } from "@open-base/core/company/organization/domain/values/management-graph.value"

function hasCycle(managersByEmployee: ReadonlyMap<string, ReadonlyArray<string>>): boolean {
  return new ManagementGraphValue({
    relations: [...managersByEmployee].flatMap((entry) =>
      entry[1].map((managerEmployeeId) => ({ employeeId: entry[0], managerEmployeeId })),
    ),
  }).hasCycle
}

describe("ManagementGraphValue", () => {
  test("accepts an empty graph and managers with no outgoing relations", () => {
    expect(hasCycle(new Map<string, string[]>())).toBe(false)
    expect(hasCycle(new Map([["employee", ["manager", "manager"]]]))).toBe(false)
  })

  test("rejects self-reporting and disconnected cycles", () => {
    expect(hasCycle(new Map([["a", ["a"]]]))).toBe(true)
    expect(
      hasCycle(
        new Map([
          ["unrelated", ["leader"]],
          ["a", ["b", "c"]],
          ["b", ["a"]],
        ]),
      ),
    ).toBe(true)
  })

  test("detects a cycle in either branch order without treating a shared manager as a cycle", () => {
    for (const managers of [
      ["b", "c"],
      ["c", "b"],
    ]) {
      const graph = new Map([
        ["a", managers],
        ["b", ["d"]],
        ["c", ["d"]],
      ])
      expect(hasCycle(graph)).toBe(false)
      graph.set("b", ["a"])
      expect(hasCycle(graph)).toBe(true)
      expect(hasCycle(new Map([...graph].toReversed()))).toBe(true)
    }
  })

  test("handles deep branching without enumerating exponentially many paths or exhausting the stack", () => {
    const graph = new Map<string, string[]>()
    for (const index of Array.from({ length: 20_000 }, (_, index) => index)) {
      graph.set(`a:${index}`, [`a:${index + 1}`, `b:${index + 1}`])
      graph.set(`b:${index}`, [`a:${index + 1}`, `b:${index + 1}`])
    }
    expect(hasCycle(graph)).toBe(false)
    graph.set("b:20000", ["a:0"])
    expect(hasCycle(graph)).toBe(true)
  })

  test("在籍していない上長の先へはたどらず、直前の上長までは届く", () => {
    const graph = new ManagementGraphValue({
      relations: [
        { employeeId: "a", managerEmployeeId: "b" },
        { employeeId: "b", managerEmployeeId: "c" },
      ],
    })
    const isManagedBy = (managerEmployeeId: string, eligible: ReadonlyArray<string>) =>
      graph.isManagedBy({
        employeeId: "a",
        managerEmployeeId,
        eligibleEmployeeIds: new Set(eligible),
      })

    expect(isManagedBy("c", ["a", "b", "c"])).toBe(true)
    expect(isManagedBy("c", ["a", "c"])).toBe(false)
    expect(isManagedBy("b", ["a", "c"])).toBe(true)
    expect(isManagedBy("a", ["a", "b", "c"])).toBe(false)
  })
})
