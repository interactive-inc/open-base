import { PERMISSION_CATALOG } from "@/api/http/permissions/permission.catalog"
import { expect, test } from "vitest"

test("この製品の権限は、別に配備したアプリの権限と名前が重ならない", () => {
  expect(PERMISSION_CATALOG.filter((entry) => entry.key.startsWith("app:"))).toEqual([])
})
