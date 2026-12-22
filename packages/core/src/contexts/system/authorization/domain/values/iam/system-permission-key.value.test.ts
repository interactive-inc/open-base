import { SYSTEM_PERMISSION_KEYS } from "@open-base/core/system/authorization/lib/access/system-permission-key"
import { expect, test } from "vitest"

test("portable System IAM core owns only the universal permission keys", () => {
  expect(SYSTEM_PERMISSION_KEYS).toEqual(["system:admin", "iam:read", "iam:write"])
  expect(new Set(SYSTEM_PERMISSION_KEYS).size).toBe(SYSTEM_PERMISSION_KEYS.length)
})
