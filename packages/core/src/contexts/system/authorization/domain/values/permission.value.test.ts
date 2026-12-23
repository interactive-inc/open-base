import { describe, expect, test } from "vitest"
import { PermissionValue } from "@open-base/core/system/authorization/domain/values/permission.value"

describe("PermissionValue", () => {
  test("accepts a namespaced permission and caches parsed values", () => {
    const first = PermissionValue.from("resource:read:all")
    const second = PermissionValue.from("resource:read:all")

    expect(first).toBeInstanceOf(PermissionValue)
    expect(first?.key).toBe("resource:read:all")
    expect(second).toBe(first)
  })

  test("rejects malformed or unnamespaced values", () => {
    expect(PermissionValue.from("resource")).toBeNull()
    expect(PermissionValue.from("Resource:read")).toBeNull()
    expect(PermissionValue.from("resource::read")).toBeNull()
    expect(() => PermissionValue.known("invalid")).toThrow("Invalid permission key")
  })
})
