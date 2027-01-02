import { AccountLifecycleService } from "@open-base/core/access/identity/domain/services/account-lifecycle.service"
import { describe, expect, test } from "vitest"

const lifecycle = new AccountLifecycleService()
const active = {
  status: "active",
  tokenVersion: 4,
  closed: false,
  updatedAtMs: 100,
  at: new Date(100),
} as const

describe("AccountLifecycleService", () => {
  test("状態を保ってセッションだけを失効できる", () => {
    for (const status of ["active", "suspended", "locked"] as const) {
      expect(lifecycle.decide({ ...active, status, change: status })).toBe("unchanged")
      expect(lifecycle.decide({ ...active, status, change: "invalidate_sessions" })).toEqual({
        status,
        tokenVersion: 5,
      })
    }
  })

  test("状態が同じでも、閉鎖、無効な日時、更新より前の日時を順に確かめる", () => {
    const closed = { ...active, closed: true, change: "active", at: new Date(NaN) } as const
    expect(lifecycle.decide(closed)).toBe("account_closed")
    expect(lifecycle.decide({ ...closed, closed: false })).toBe("invalid_shape")
    expect(lifecycle.decide({ ...active, at: new Date(99), change: "active" })).toBe(
      "transition_before_last_update",
    )
  })

  test("版の上限でも管理上の停止を維持し、セッションの失効は拒否する", () => {
    const max = { ...active, status: "suspended", tokenVersion: Number.MAX_SAFE_INTEGER } as const
    expect(lifecycle.decide({ ...max, change: "locked" })).toBe("unchanged")
    expect(lifecycle.decide({ ...max, change: "invalidate_sessions" })).toBe(
      "token_version_exhausted",
    )
  })
})
