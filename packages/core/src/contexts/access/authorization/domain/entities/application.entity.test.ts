import { ApplicationEntity } from "@open-base/core/access/authorization/domain/entities/application.entity"
import { InvalidApplicationError } from "@open-base/core/access/authorization/domain/errors"
import { describe, expect, test } from "vitest"

const at = new Date("2026-01-01T00:00:00.000Z")
const read = { key: "app:reports:read", description: "読む" }
const publish = { key: "app:reports:dashboard:publish", description: "公開する" }

function create(permissions: ReadonlyArray<unknown>) {
  return ApplicationEntity.create({
    id: "6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15",
    key: "reports",
    name: "Reports",
    permissions,
    revision: 1,
    createdAt: at,
    updatedAt: at,
  })
}

describe("ApplicationEntity", () => {
  test.each([
    ["ほかのアプリの権限", "app:billing:read", "foreign_permission"],
    ["アプリのkeyが前方だけ一致する権限", "app:reports_old:read", "foreign_permission"],
    ["業務の権限", "system:admin", "foreign_permission"],
    ["操作の無い名前", "app:reports", "foreign_permission"],
    ["形の違う名前", "app:reports:Read", "invalid_shape"],
  ])("%sは登録できない", (_label, key, reason) => {
    expect(create([{ key, description: "読む", retired: false }])).toMatchObject({ reason })
  })

  test("同じ権限を二度登録できない", () => {
    const permission = { ...read, retired: false }
    expect(create([permission, permission])).toMatchObject({ reason: "duplicate_permissions" })
  })

  test("渡さなかった権限は廃止にし、もう一度渡すと使えるようになる", () => {
    const application = create([
      { ...read, retired: false },
      { ...publish, retired: false },
    ])
    if (application instanceof InvalidApplicationError) {
      throw application
    }
    const reduced = application.revise({ name: "Reports", permissions: [read], at })
    if (reduced instanceof InvalidApplicationError) {
      throw reduced
    }
    expect(reduced.revision).toBe(2)
    expect(reduced.permissions).toEqual([
      { ...publish, retired: true },
      { ...read, retired: false },
    ])
    const restored = reduced.revise({ name: "Reports", permissions: [read, publish], at })
    expect(restored).toMatchObject({
      permissions: [
        { ...publish, retired: false },
        { ...read, retired: false },
      ],
    })
    expect(reduced.revise({ name: "Reports", permissions: [], at: new Date(0) })).toMatchObject({
      reason: "update_before_last_update",
    })
  })
})
