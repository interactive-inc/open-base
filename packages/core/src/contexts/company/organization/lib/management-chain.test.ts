import { describe, expect, test } from "vitest"
import { managementChain } from "@open-base/core/company/organization/lib/management-chain"

describe("managementChain.hasManagementCycle", () => {
  test("accepts an empty graph and managers with no outgoing relations", () => {
    expect(managementChain.hasManagementCycle(new Map<string, string[]>())).toBe(false)
    expect(
      managementChain.hasManagementCycle(new Map([["employee", ["manager", "manager"]]])),
    ).toBe(false)
  })

  test("rejects self-reporting and disconnected cycles", () => {
    expect(managementChain.hasManagementCycle(new Map([["a", ["a"]]]))).toBe(true)
    expect(
      managementChain.hasManagementCycle(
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
      expect(managementChain.hasManagementCycle(graph)).toBe(false)
      graph.set("b", ["a"])
      expect(managementChain.hasManagementCycle(graph)).toBe(true)
      expect(managementChain.hasManagementCycle(new Map([...graph].toReversed()))).toBe(true)
    }
  })

  test("handles deep branching without enumerating exponentially many paths or exhausting the stack", () => {
    const graph = new Map<string, string[]>()
    for (const index of Array.from({ length: 20_000 }, (_, index) => index)) {
      graph.set(`a:${index}`, [`a:${index + 1}`, `b:${index + 1}`])
      graph.set(`b:${index}`, [`a:${index + 1}`, `b:${index + 1}`])
    }
    expect(managementChain.hasManagementCycle(graph)).toBe(false)
    graph.set("b:20000", ["a:0"])
    expect(managementChain.hasManagementCycle(graph)).toBe(true)
  })
})
