import {
  SYSTEM_FEATURE_PERMISSION_KEYS,
  SYSTEM_PERMISSION_KEYS,
} from "@open-base/core/system/authorization/permissions"
import { expect, test } from "vitest"

test("portable System IAM core owns only the universal permission keys", () => {
  expect(SYSTEM_PERMISSION_KEYS).toEqual(["system:admin", "iam:read", "iam:write"])
  expect(new Set(SYSTEM_PERMISSION_KEYS).size).toBe(SYSTEM_PERMISSION_KEYS.length)
})

test("System feature permission keys are exactly the non-core System vocabulary, no duplicates", () => {
  expect(SYSTEM_FEATURE_PERMISSION_KEYS).toEqual([
    "account:manage",
    "audit:read",
    "audit:export",
    "notification:send",
    "batch:view",
    "system:procedure:read",
    "system:procedure:read:all",
    "system:work:read",
    "system:work:create",
    "system:work:perform",
    "system:work:review",
    "system:work:manage",
    "personal_data:erase",
  ])
  expect(new Set(SYSTEM_FEATURE_PERMISSION_KEYS).size).toBe(SYSTEM_FEATURE_PERMISSION_KEYS.length)
})
