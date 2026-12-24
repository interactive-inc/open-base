import { productionSources, sourceText } from "@tests/sources"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"
import { describe, expect, test } from "vitest"
import { getTableColumns } from "drizzle-orm"

describe("System AccountEntity profile boundary", () => {
  test("System AccountEntity schema does not expose a display name", () => {
    expect(Object.keys(getTableColumns(systemAccounts))).not.toContain("name")
  })

  test("System production source does not read or define a downstream AccountEntity profile", () => {
    const violations = productionSources("system")
      .filter((path) => !path.endsWith(".test.ts") && !path.startsWith("test/"))
      .filter((path) => {
        const source = sourceText(path)
        return /users\.name|display(?:_name|Name)|UserProfile|AccountProfile/.test(source)
      })

    expect(violations).toEqual([])
  })
})
