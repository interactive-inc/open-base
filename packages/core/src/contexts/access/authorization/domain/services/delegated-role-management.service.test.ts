import { describe, expect, test } from "vitest"
import { DelegatedRoleManagementService } from "@open-base/core/access/authorization/domain/services/delegated-role-management.service"

const service = new DelegatedRoleManagementService()
const grant: Parameters<DelegatedRoleManagementService["allows"]>[0] = {
  delegation: {
    id: "delegation-1",
    managerAccountId: "manager",
    groupId: "north",
    roleId: "reporter",
    permissionKeys: ["records:read", "records:create"],
    startsAt: new Date(100),
    endsAt: new Date(500),
    revokedAt: null,
  },
  actor: { accountId: "manager", active: true, managedGroupIds: ["south", "north"] },
  target: { accountId: "member", active: true, groupIds: ["north", "east"] },
  role: {
    id: "reporter",
    permissionKeys: ["records:create", "records:read"],
    sensitive: false,
    privileged: false,
  },
  change: { kind: "grant" },
  at: new Date(150),
}
const binding = {
  delegationId: "delegation-1",
  accountId: "member",
  groupId: "north",
  roleId: "reporter",
}

describe("委任された人がグループの一員のロールを付け外しする", () => {
  test("兼務先のうち、同じ委任で許可された範囲だけを使える", () => {
    expect(service.allows(grant)).toBe(true)
    expect(service.allows({ ...grant, change: { kind: "revoke", binding } })).toBe(true)
    expect(service.allows({ ...grant, target: { ...grant.target, groupIds: ["south"] } })).toBe(
      false,
    )
    expect(service.allows({ ...grant, actor: { ...grant.actor, managedGroupIds: ["east"] } })).toBe(
      false,
    )
    expect(service.allows({ ...grant, actor: { ...grant.actor, accountId: "other" } })).toBe(false)
    expect(service.allows({ ...grant, role: { ...grant.role, id: "other" } })).toBe(false)
  })

  test("付与と解除のどちらも、本人、異動後、停止中には使えない", () => {
    for (const update of [
      { target: { ...grant.target, accountId: "manager" } },
      { actor: { ...grant.actor, managedGroupIds: [] } },
      { target: { ...grant.target, groupIds: [] } },
      { actor: { ...grant.actor, active: false } },
      { target: { ...grant.target, active: false } },
    ]) {
      expect(service.allows({ ...grant, ...update })).toBe(false)
      expect(
        service.allows({
          ...grant,
          ...update,
          change: {
            kind: "revoke",
            binding: { ...binding, accountId: update.target?.accountId ?? binding.accountId },
          },
        }),
      ).toBe(false)
    }
  })

  test("開始を含み、終了と取消の時点を含まない", () => {
    for (const at of [100, 499]) {
      expect(service.allows({ ...grant, at: new Date(at) })).toBe(true)
    }
    for (const at of [99, 500, NaN]) {
      expect(service.allows({ ...grant, at: new Date(at) })).toBe(false)
    }
    for (const revokedAt of [100, 150, 151]) {
      expect(
        service.allows({
          ...grant,
          delegation: { ...grant.delegation, revokedAt: new Date(revokedAt) },
        }),
      ).toBe(revokedAt > 150)
    }
    for (const update of [
      { endsAt: new Date(100) },
      { endsAt: new Date(NaN) },
      { startsAt: new Date(NaN) },
      { revokedAt: new Date(NaN) },
      { id: "" },
    ]) {
      expect(service.allows({ ...grant, delegation: { ...grant.delegation, ...update } })).toBe(
        false,
      )
    }
  })

  test("委任時の権限と違う追加・削除・入替、機微・管理の指定を断る", () => {
    for (const update of [
      { permissionKeys: ["records:read", "records:create", "records:delete"] },
      { permissionKeys: ["records:read"] },
      { permissionKeys: ["records:read", "records:delete"] },
      { permissionKeys: ["records:read", "records:read"] },
      { sensitive: true },
      { privileged: true },
    ]) {
      expect(service.allows({ ...grant, role: { ...grant.role, ...update } })).toBe(false)
    }
  })

  test("委任とロールの双方に同じ指定があっても権限管理、空欄、重複は断る", () => {
    for (const permissionKeys of [
      ["iam:write"],
      ["iam:read"],
      ["system:admin"],
      ["account:manage"],
      ["personal_data:erase"],
      ["records:read", "records:read"],
      [" "],
      [],
    ]) {
      expect(
        service.allows({
          ...grant,
          delegation: { ...grant.delegation, permissionKeys },
          role: { ...grant.role, permissionKeys },
        }),
      ).toBe(false)
    }
  })

  test("他の委任やグループ、別の人やロールに由来する割り当ては外せない", () => {
    for (const update of [
      { delegationId: "delegation-2" },
      { groupId: "east" },
      { roleId: "other" },
      { accountId: "other" },
    ]) {
      expect(
        service.allows({
          ...grant,
          change: { kind: "revoke", binding: { ...binding, ...update } },
        }),
      ).toBe(false)
    }
  })
})
