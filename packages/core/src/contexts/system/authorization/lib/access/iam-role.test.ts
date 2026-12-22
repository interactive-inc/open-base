import { expect, test } from "vitest"
import { iamRoleKeySchema } from "@open-base/core/system/authorization/lib/access/iam-role"

test("ロールには名前空間を必要とする", () => {
  expect(iamRoleKeySchema.safeParse("system:reader").success).toBe(true)
  expect(iamRoleKeySchema.safeParse("reader").success).toBe(false)
})
