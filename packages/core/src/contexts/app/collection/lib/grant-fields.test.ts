import { grantFields } from "@open-base/core/app/collection/lib/grant-fields"
import { expect, test } from "vitest"

test("定義の変更には参照と設計の権限が必要で、検索には参照だけを求める", () => {
  expect(grantFields.requiredPermissions("definition")).toEqual([
    "collection:read",
    "collection:design",
  ])
  expect(grantFields.requiredPermissions("search")).toEqual(["collection:read"])
  expect(grantFields.grantOperations.safeParse(["search", "search"]).success).toBe(false)
})
