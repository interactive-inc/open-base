import { RoleBindingAssignmentService } from "@open-base/core/system/authorization/domain/services/role-binding-assignment.service"
import { describe, expect, test } from "vitest"

const assignment = new RoleBindingAssignmentService()

describe("RoleBindingAssignmentService", () => {
  test("初期付与には管理者か、割り当てる権限をすべて持つ割当担当者が要る", () => {
    const role = ["record:read", "record:write"]
    expect(assignment.coversRolePermissions(new Set(["system:admin"]), role)).toBe(true)
    expect(assignment.coversRolePermissions(new Set(["iam:write", ...role]), role)).toBe(true)
    expect(assignment.coversRolePermissions(new Set(["iam:write", "record:read"]), role)).toBe(
      false,
    )
    expect(assignment.coversRolePermissions(new Set(role), role)).toBe(false)
    expect(assignment.coversRolePermissions(new Set(), [])).toBe(false)
    expect(assignment.coversRolePermissions(new Set(["iam:write"]), [])).toBe(true)
  })

  test("再委任では順序や重複で判定を変えず、役割にない権限を補わない", () => {
    const actor = new Set(["iam:write", "record:read", "record:write"])
    expect(
      assignment.coversRolePermissions(actor, ["record:write", "record:read", "record:write"]),
    ).toBe(true)
    expect(
      assignment.coversRolePermissions(actor, ["record:read", "record:delete", "record:read"]),
    ).toBe(false)
    expect(assignment.coversRolePermissions(actor, ["system:admin"])).toBe(false)
  })

  test("自己付与と他の利用者への付与を区別する", () => {
    expect(assignment.isSelfAssignment("one", "one")).toBe(true)
    expect(assignment.isSelfAssignment("one", "two")).toBe(false)
  })
})
