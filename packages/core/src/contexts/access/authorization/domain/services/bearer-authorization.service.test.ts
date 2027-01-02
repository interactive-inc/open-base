import { BearerAuthorizationService } from "@open-base/core/access/authorization/domain/services/bearer-authorization.service"
import { describe, expect, test } from "vitest"

const bearer = new BearerAuthorizationService()

describe("BearerAuthorizationService", () => {
  test("正しいBearer tokenを読む", () => {
    const header = "Bearer abc.def-123_456"

    const authorization = bearer.read(header)

    expect(authorization).toEqual({ kind: "token", token: "abc.def-123_456" })
    expect(Object.isFrozen(authorization)).toBe(true)
  })

  test("Bearer以外はcredentialなしとして扱う", () => {
    for (const header of [undefined, "", "Basic abc", "Digest abc", "BearerX abc"]) {
      expect(bearer.read(header)).toEqual({ kind: "absent" })
    }
  })

  test("Bearer schemeがある壊れたcredentialを区別する", () => {
    for (const header of ["Bearer", "Bearer ", "Bearer\tabc def", "Bearer abc def"]) {
      expect(bearer.read(header)).toEqual({ kind: "malformed" })
    }
  })
})
