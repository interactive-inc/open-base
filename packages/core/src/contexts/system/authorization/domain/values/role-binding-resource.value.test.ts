import { RoleBindingResourceValue } from "@open-base/core/system/authorization/domain/values/role-binding-resource.value"
import { describe, expect, test } from "vitest"

describe("RoleBindingResourceValue", () => {
  test("名前空間の無い種類、空か長過ぎる識別子、余分な項目を拒否する", () => {
    expect(RoleBindingResourceValue.create({ type: "example:resource", id: "r-1" })).toEqual({
      type: "example:resource",
      id: "r-1",
    })
    for (const input of [
      { type: "resource", id: "r-1" },
      { type: "example:resource", id: "" },
      { type: "example:resource", id: "a".repeat(256) },
      { type: "example:resource", id: "r-1", extra: true },
      { type: "example:resource" },
      null,
    ]) {
      expect(RoleBindingResourceValue.create(input)).toBeInstanceOf(Error)
    }
  })

  test("区切りの文字を含む識別子でも、範囲の鍵が衝突しない", () => {
    const first = new RoleBindingResourceValue({ type: "example:resource", id: 'a","b' })
    const second = new RoleBindingResourceValue({ type: 'example:resource","a', id: "b" })

    expect(first.scopeKey).not.toBe(second.scopeKey)
    expect(new RoleBindingResourceValue({ type: "example:resource", id: "r-1" }).scopeKey).toBe(
      '["example:resource","r-1"]',
    )
  })
})
