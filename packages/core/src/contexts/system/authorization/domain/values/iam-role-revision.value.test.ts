import { IamRoleRevisionValue } from "@open-base/core/system/authorization/domain/values/iam-role-revision.value"
import { expect, test } from "vitest"

test("権限一覧の整列と重複を区別し、並び順が先に崩れていても重複を先に返す", () => {
  for (const permissions of [[], ["a:read"], ["a:read", "a:write", "b:read"]]) {
    expect(IamRoleRevisionValue.permissionIssue(permissions)).toBeNull()
  }
  expect(IamRoleRevisionValue.permissionIssue(["b:read", "a:read"])).toBe("permissions_not_sorted")
  for (const invalid of [
    ["a:read", "a:read"],
    ["b:read", "a:read", "b:read"],
  ]) {
    expect(IamRoleRevisionValue.permissionIssue(invalid)).toBe("duplicate_permissions")
  }
})
test("管理ロール、日時不正、時刻逆行、同一内容、変更ありの順に判定する", () => {
  const current = {
    kind: "custom" as const,
    name: "Reader",
    description: null,
    permissionKeys: ["a:read"],
  }
  const revision = { ...current, at: new Date(10) }
  const same = new IamRoleRevisionValue(revision)
  expect(same.decide(current, 10)).toBe("unchanged")
  expect(same.decide(current, 11)).toBe("update_before_last_update")
  const invalid = new IamRoleRevisionValue({ ...revision, at: new Date(Number.NaN) })
  expect(invalid.decide(current, 10)).toBe("invalid_shape")
  expect(invalid.decide({ ...current, kind: "managed" }, 10)).toBe("managed_role_mutation")
  for (const change of [
    { name: "Other" },
    { description: "New" },
    { permissionKeys: [] },
    { permissionKeys: ["b:read"] },
  ]) {
    expect(new IamRoleRevisionValue({ ...revision, ...change }).decide(current, 9)).toBe("changed")
  }
})
