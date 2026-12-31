import type { PermissionExpectation } from "@open-base/core/company/procedure/domain/values/permission-expectation.value"
import { CompanyPermissionCheckService } from "@open-base/core/company/procedure/domain/services/company-permission-check.service"
import { expect, test, vi } from "vitest"

const date = "2026-01-01"
const at = new Date(date + "T00:00:00Z")
const mandate = { managerId: "manager", position: "lead", roleId: "role" }
const rows = ["manager", "a", "b", "b", null].map((accountId) => ({
  employeeId: accountId ?? "missing",
  accountId,
  unitId: accountId === "b" ? "child" : "unit",
  position: accountId === "b" ? "lead" : "member",
}))
const props = {
  at,
  today: date,
  projectedOn: date,
  bypass: true,
  units: new Set(["unit"]),
  roles: new Map([["role-key", { roleId: "role" }]]),
  privateUnits: new Set(["unit"]),
  known: new Set(["read"]),
  mandates: new Map([["unit", [mandate]]]),
  targets: new Map([["unit", rows]]),
  current: () => false,
  proposed: () => true,
  hasPermission: (id: string) => id === "b",
  allows: (_m: typeof mandate, _r: { roleId: string }, id: string) => id === "a",
}
const check = (rule: PermissionExpectation) => ({
  id: "check",
  revision: 2,
  enabled: true,
  starts_at: at.toISOString(),
  ends_at: null,
  rule,
})
const grant = {
  kind: "grant",
  unit_id: "unit",
  target_unit_id: "unit",
  include_descendants: true,
  position: "lead",
  role_id: "role-key",
  expected: "approval_required",
} as const
const permission = {
  kind: "unit_permission",
  unit_id: "unit",
  include_descendants: true,
  permission: "read",
  expected: false,
} as const

test("任命と本人の組み合わせを一度だけ調べ、即時付与の範囲だけを変える", () => {
  const allows = vi.fn(props.allows)
  const result = new CompanyPermissionCheckService({ ...props, allows }).evaluate(check(grant))
  expect(allows.mock.calls.map((args) => args[2])).toEqual(["a", "b"])
  expect(result.current).toMatchObject({
    checked: 2,
    mismatched: 1,
    unverified: 1,
    status: "mismatch",
    actual: { forbidden: 1, approval_required: 1, immediate: 0 },
  })
  expect(result.proposed).toMatchObject({
    checked: 2,
    mismatched: 2,
    unverified: 1,
    status: "mismatch",
    actual: { forbidden: 1, approval_required: 0, immediate: 1 },
  })
  expect(JSON.stringify(result)).not.toContain("manager")
})

test("承認省略を有効にしても任命や対象不在を成功にしない", () => {
  const run = new CompanyPermissionCheckService({
    ...props,
    mandates: new Map<string, (typeof mandate)[]>(),
  })
  expect(run.evaluate(check({ kind: "approval_bypass", expected: true })).current.status).toBe(
    "matched",
  )
  expect(run.evaluate(check(grant)).current.reason).toBe("no_mandate")
  const self = new CompanyPermissionCheckService({
    ...props,
    targets: new Map([["unit", rows.slice(0, 1)]]),
  })
  expect(self.evaluate(check(grant)).current.reason).toBe("no_target")
})

test("兼務と配下、役職、アカウント未確定、未定義の権限を区別する", () => {
  const run = new CompanyPermissionCheckService(props)
  expect(run.evaluate(check(permission)).current).toMatchObject({
    checked: 3,
    mismatched: 1,
    unverified: 1,
    actual: 1,
    status: "mismatch",
  })
  expect(run.evaluate(check({ ...permission, include_descendants: false })).current).toMatchObject({
    checked: 2,
    status: "unverified",
    actual: 0,
  })
  expect(
    run.evaluate(check({ ...permission, position: "lead", expected: true })).current,
  ).toMatchObject({ checked: 1, status: "matched", actual: 1 })
  expect(run.evaluate(check({ ...permission, permission: "unknown" })).current.reason).toBe(
    "unknown_permission",
  )
  const missing = new CompanyPermissionCheckService({ ...props, hasPermission: () => null })
  expect(missing.evaluate(check(permission)).current).toMatchObject({
    checked: 0,
    unverified: 4,
    status: "unverified",
  })
})

test("同じ管理者を二度数えず、最新の台帳が無ければ部署の点検を未確認にする", () => {
  const run = new CompanyPermissionCheckService({
    ...props,
    mandates: new Map([["unit", [mandate, mandate]]]),
  })
  const count = {
    kind: "manager_count",
    unit_id: "unit",
    role_id: "role-key",
    position: "lead",
    minimum: 2,
  } as const
  expect(run.evaluate(check(count)).current).toMatchObject({ status: "mismatch", actual: 1 })
  expect(run.evaluate(check({ ...count, minimum: 0 })).current.status).toBe("unverified")
  expect(
    run.evaluate(check({ kind: "unit_private", unit_id: "unit", expected: true })).current.status,
  ).toBe("matched")
  const old = new CompanyPermissionCheckService({ ...props, projectedOn: null })
  expect(old.evaluate(check(grant)).current.reason).toBe("projection_not_current")
  expect(old.evaluate(check({ kind: "approval_bypass", expected: false })).current.status).toBe(
    "mismatch",
  )
})

test("開始を含み終了を含まず、停止と不正な期間を区別する", () => {
  const run = new CompanyPermissionCheckService({ ...props, proposed: undefined })
  const r = check({ kind: "approval_bypass", expected: true })
  expect(run.evaluate(r)).not.toHaveProperty("proposed")
  expect(run.evaluate(r).current.status).toBe("matched")
  expect(run.evaluate({ ...r, enabled: false }).current.reason).toBe("disabled")
  expect(run.evaluate({ ...r, starts_at: "invalid" }).current.reason).toBe("invalid_period")
  expect(run.evaluate({ ...r, starts_at: "2027-01-01" }).current.reason).toBe("not_started")
  expect(run.evaluate({ ...r, starts_at: "2025-01-01", ends_at: r.starts_at }).current.reason).toBe(
    "expired",
  )
})
