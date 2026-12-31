import { describe, expect, test } from "vitest"
import { LoginAttemptLimitService } from "@open-base/core/system/identity/domain/services/login-attempt-limit.service"

describe("認証の試行回数", () => {
  const limits = new LoginAttemptLimitService()

  test("記録前は上限に達したら拒否し、今回を含む記録なら上限まで認める", () => {
    expect(limits.windowStart(900_001).getTime()).toBe(1)
    expect(limits.limited(9, "before")).toBe(false)
    expect(limits.limited(10, "before")).toBe(true)
    expect(limits.limited(10, "after")).toBe(false)
    expect(limits.limited(11, "after")).toBe(true)
  })

  test("組み合わせ、アカウント、接続元の順に数え、同時に超えれば接続元の拒否を優先する", () => {
    expect(limits.afterLogin(10, 20, 50)).toBeNull()
    expect(limits.afterLogin(11, 20, 50)).toBe("network")
    expect(limits.afterLogin(10, 21, 50)).toBe("account")
    expect(limits.afterLogin(10, 20, 51)).toBe("network")
    expect(limits.afterLogin(11, 21, 50)).toBe("network")
    expect(limits.afterLogin(10, 21, 51)).toBe("network")
  })

  test("試行を記録できる文字数の境界と NUL を確かめる", () => {
    for (const field of ["identifier", "ip"] as const) {
      const max = field === "identifier" ? 2048 : 255
      expect(limits.accepts("", field)).toBe(false)
      expect(limits.accepts("a\u0000b", field)).toBe(false)
      expect(limits.accepts("a".repeat(max), field)).toBe(true)
      expect(limits.accepts("a".repeat(max + 1), field)).toBe(false)
    }
  })
})
