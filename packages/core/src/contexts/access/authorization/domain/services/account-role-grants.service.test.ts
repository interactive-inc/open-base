import { describe, expect, test } from "vitest"
import { IamRoleEntity } from "@open-base/core/access/authorization/domain/entities/iam-role.entity"
import { RoleBindingEntity } from "@open-base/core/access/authorization/domain/entities/role-binding.entity"
import { AccountRoleGrantsService } from "@open-base/core/access/authorization/domain/services/account-role-grants.service"

const grants = new AccountRoleGrantsService()
const a = { type: "team:unit", id: "A" }
const b = { type: "team:unit", id: "B" }
const record = {
  account_status: "active",
  account_id: "00000000-0000-4000-8000-000000000001",
  role_id: "00000000-0000-4000-8000-000000000002",
  role_key: "team:reader",
  role_kind: "custom",
  role_resource_type: a.type,
  role_name: "Reader",
  role_created_at: "2024-02-29T00:00:00.000Z",
  role_updated_at: "2024-02-29T01:00:00.000Z",
  binding_id: "00000000-0000-4000-8000-000000000003",
  binding_created_at: 20,
  revoked_at: 30,
  resource_type: a.type,
  resource_id: a.id,
  permission_key: "document:read",
}
const global = {
  ...record,
  role_id: "00000000-0000-4000-8000-000000000004",
  role_key: "all:viewer",
  role_resource_type: null,
  binding_id: "00000000-0000-4000-8000-000000000005",
  binding_created_at: 10,
  revoked_at: null,
  resource_type: null,
  resource_id: null,
  permission_key: "calendar:read",
}
const other = {
  ...record,
  binding_id: "00000000-0000-4000-8000-000000000006",
  resource_id: b.id,
  revoked_at: null,
}

function restore(rows: Record<string, unknown>[] | undefined) {
  return grants.restore(rows, IamRoleEntity, RoleBindingEntity)
}

describe("AccountRoleGrantsService", () => {
  test("取得失敗と停止中と未付与を区別する", () => {
    expect(restore(undefined)).toEqual(new Error("System IAM authorization rows are missing"))
    expect(restore([])).toBeNull()
    expect(restore([{ ...record, account_status: "suspended" }])).toBeNull()
    expect(restore([{ ...record, binding_id: null, role_id: null }])).toEqual({
      roles: [],
      bindings: [],
    })
    expect(grants.resolve(null, { resource: null, at: new Date(20) })).toBeNull()
    const error = new Error("read failed")
    expect(grants.resolve(error, { resource: a, at: new Date(20) })).toBe(error)
    expect(grants.resolve(error, { resource: a, at: new Date(NaN) })).toEqual(
      new Error("System authorization time is invalid"),
    )
  })

  test("不正な識別子・存在しない暦日・対象の種類の不一致は、他の付与が有効でも断る", () => {
    for (const invalid of [
      { role_id: 1 },
      { binding_id: false },
      { role_created_at: "2023-02-29T00:00:00.000Z" },
      { role_updated_at: "invalid" },
      { binding_created_at: "invalid" },
      { revoked_at: 19 },
      { resource_id: null },
      { resource_type: "department:unit" },
    ]) {
      expect(restore([global, { ...record, ...invalid }])).toBeInstanceOf(Error)
    }
  })

  test("同じ付与の権限をまとめ、対象が違っても一つのロールとして扱う", () => {
    const graph = restore([
      record,
      global,
      other,
      { ...record, permission_key: "document:edit" },
      record,
    ])
    if (graph instanceof Error || !graph) {
      throw new Error("expected grants")
    }
    expect(graph.roles).toHaveLength(2)
    expect(graph.roles[0]).toBeInstanceOf(IamRoleEntity)
    expect(graph.roles[0]?.permissionKeys).toEqual(["document:edit", "document:read"])
    expect(graph.bindings).toHaveLength(3)
    expect(graph.bindings[0]).toBeInstanceOf(RoleBindingEntity)
    const scoped = new Map([
      ['["team:unit","A"]', new Set(["document:edit", "document:read"])],
      ['["team:unit","B"]', new Set(["document:edit", "document:read"])],
    ])
    expect(grants.resolve(graph, { resource: null, at: new Date(20) })).toEqual({
      permissionKeys: new Set(["calendar:read"]),
      roleKeys: ["all:viewer"],
      scopedPermissionKeys: scoped,
    })
    expect(grants.resolve(graph, { resource: a, at: new Date(20) })).toEqual({
      permissionKeys: new Set(["document:edit", "document:read", "calendar:read"]),
      roleKeys: ["all:viewer", "team:reader"],
      scopedPermissionKeys: scoped,
    })
    expect(
      grants.resolve(graph, { resource: { type: "group:unit", id: a.id }, at: new Date(20) }),
    ).toEqual({
      permissionKeys: new Set(["calendar:read"]),
      roleKeys: ["all:viewer"],
      scopedPermissionKeys: scoped,
    })
  })

  test("付与の開始を含み、失効の瞬間から使えず、他の対象や過去の結果と権限を共有しない", () => {
    const graph = restore([record, other])
    const before = grants.resolve(graph, { resource: a, at: new Date(19) })
    const atStart = grants.resolve(graph, { resource: a, at: new Date(20) })
    const atEnd = grants.resolve(graph, { resource: a, at: new Date(30) })
    const otherActive = grants.resolve(graph, { resource: b, at: new Date(30) })
    expect(before).toEqual({
      permissionKeys: new Set(),
      scopedPermissionKeys: new Map(),
      roleKeys: [],
    })
    expect(atStart).toMatchObject({ roleKeys: ["team:reader"] })
    expect(atEnd).toEqual({
      permissionKeys: new Set(),
      scopedPermissionKeys: new Map([['["team:unit","B"]', new Set(["document:read"])]]),
      roleKeys: [],
    })
    expect(otherActive).toMatchObject({ roleKeys: ["team:reader"] })
    if (atStart instanceof Error || !atStart || atEnd instanceof Error || !atEnd) {
      throw new Error("expected grants")
    }
    const scopes = atStart.scopedPermissionKeys
    expect(scopes.get('["team:unit","A"]')).not.toBe(scopes.get('["team:unit","B"]'))
    expect(scopes.get('["team:unit","B"]')).not.toBe(
      atEnd.scopedPermissionKeys.get('["team:unit","B"]'),
    )
  })
})
