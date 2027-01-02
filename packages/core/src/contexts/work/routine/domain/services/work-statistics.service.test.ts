import { expect, test } from "vitest"
import { WorkStatisticsService } from "@open-base/core/work/routine/domain/services/work-statistics.service"

const row = {
  accountId: "a",
  snapshotKind: null,
  viaAgentId: null,
  workId: "check",
  day: "2026-05-01",
  outcome: "ok",
  count: 1,
}

test("記録時点の人、代理実行、AI と不明を分け、同じ実績だけを足す", () => {
  const calls: string[] = []
  const { rows, observedExecutors } = new WorkStatisticsService({
    counted: [
      { ...row, snapshotKind: "human" },
      row,
      { ...row, count: 2 },
      { ...row, viaAgentId: "agent" },
      { ...row, accountId: "missing" },
      { ...row, accountId: "missing", snapshotKind: "ai" },
      { ...row, accountId: "person", snapshotKind: "human", viaAgentId: "agent" },
    ],
    accountOf(id) {
      calls.push(id)
      return id === "a" ? { kind: "ai", ownerAccountId: "owner" } : null
    },
  }).count()
  expect(calls).toEqual(["a", "missing"])
  expect(observedExecutors.get("missing")).toBeNull()
  expect(rows.map((item) => [item.humanId, item.executorKind, item.count])).toEqual([
    ["a", "human", 1],
    ["owner", "ai", 3],
    ["owner", "ai", 1],
    [null, "unknown", 1],
    [null, "ai", 1],
    ["person", "delegated", 1],
  ])
})

test("責任者が同じでも業務、実行者、日、経由先、結果の違いを残す", () => {
  const counted = [
    row,
    { ...row, workId: "other" },
    { ...row, accountId: "b" },
    { ...row, day: "2026-05-02" },
    { ...row, viaAgentId: "agent" },
    { ...row, outcome: "failed" },
  ]
  const result = new WorkStatisticsService({
    counted,
    accountOf: () => ({ kind: "ai", ownerAccountId: "owner" }),
  }).count()
  expect(result.rows).toHaveLength(counted.length)
})

test("負数と安全な整数を超える合計は採用しない", () => {
  for (const count of [-1, 0.5, Number.MAX_SAFE_INTEGER]) {
    expect(() =>
      new WorkStatisticsService({
        counted: [row, { ...row, count }],
        accountOf: () => null,
      }).count(),
    ).toThrow(RangeError)
  }
})
