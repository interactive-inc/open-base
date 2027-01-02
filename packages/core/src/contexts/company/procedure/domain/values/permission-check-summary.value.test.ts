import { expect, test } from "vitest"
import { PermissionCheckSummaryValue } from "@open-base/core/company/procedure/domain/values/permission-check-summary.value"

const check = {
  id: "one",
  revision: 1,
  mode: "block",
  enabled: true,
  starts_at: "2026-01-01T00:00:00Z",
  ends_at: null,
  rule: { kind: "unit_private", unit_id: "team", expected: true },
} as const
const current = {
  status: "matched",
  reason: "unit_private",
  checked: 1,
  mismatched: 0,
  unverified: 0,
  actual: true,
} as const
const proposed = { ...current, status: "mismatch", mismatched: 1, actual: false } as const
const comparison = { id: check.id, revision: 1, projected_on: "2026-01-02", current, proposed }
const input = {
  at: new Date("2026-01-02T01:00:00Z"),
  today: "2026-01-02",
  ranAt: "2026-01-02T00:30:00Z",
  maxAgeMs: 1800000,
  bypass: false,
  recordedBypass: false,
}

test("不一致が増える変更だけを止め、採用後は比較前の値を残さない", () => {
  const summary = new PermissionCheckSummaryValue({
    checks: [check, { ...check, id: "warn", mode: "warn" }, { ...check, id: "existing" }],
    results: [
      comparison,
      { ...comparison, id: "warn" },
      { ...comparison, id: "existing", current: proposed },
    ],
  })
  expect(summary.blocking).toEqual(["one"])
  expect(summary.applied()).toEqual(
    ["one", "warn", "existing"].map((id) => ({
      id,
      revision: 1,
      projected_on: input.today,
      current: proposed,
    })),
  )
  expect(summary.results[0]).toEqual(comparison)
})

test("有効期間と版、名簿の日と経過時間を照合し、古い結果は未確認として扱う", () => {
  const summary = new PermissionCheckSummaryValue({
    checks: [
      check,
      { ...check, id: "later", starts_at: "2026-01-03T00:00:00Z" },
      { ...check, id: "ended", ends_at: input.at.toISOString() },
      { ...check, id: "disabled", enabled: false },
    ],
    results: [{ ...comparison, current: { ...proposed, checked: 2, unverified: 1 } }],
  })
  expect(summary.findings(input)).toEqual({ mismatch: 1, unverified: 1 })
  for (const changed of [
    { ranAt: null },
    { ranAt: "invalid" },
    { ranAt: "2026-01-02T01:00:01Z" },
    { maxAgeMs: 1799999 },
    { today: null },
    { today: "2026-01-03" },
  ]) {
    expect(summary.findings({ ...input, ...changed })).toEqual({ mismatch: 0, unverified: 1 })
  }
  const revised = new PermissionCheckSummaryValue({
    checks: [{ ...check, revision: 2 }],
    results: [comparison],
  })
  expect(revised.findings(input)).toEqual({ mismatch: 0, unverified: 1 })
})

test("承認省略の検査は名簿の日でなく検査時の設定と照合する", () => {
  const summary = new PermissionCheckSummaryValue({
    checks: [{ ...check, rule: { kind: "approval_bypass", expected: false } }],
    results: [{ ...comparison, projected_on: null }],
  })
  expect(summary.findings({ ...input, today: null })).toEqual({ mismatch: 0, unverified: 0 })
  expect(summary.findings({ ...input, bypass: true })).toEqual({ mismatch: 0, unverified: 1 })
})
