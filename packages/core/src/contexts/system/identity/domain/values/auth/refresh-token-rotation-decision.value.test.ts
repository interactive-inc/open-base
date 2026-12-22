import { describe, expect, test } from "vitest"
import { refreshTokenRotationDecisions } from "@open-base/core/system/identity/lib/authentication/refresh-token-rotation-decision"

describe("RefreshTokenRotationDecision", () => {
  test("defines the closed System rotation vocabulary", () => {
    expect(refreshTokenRotationDecisions).toEqual(["rotated", "reused", "invalid"])
    expect(Object.isFrozen(refreshTokenRotationDecisions)).toBe(true)
  })
})
