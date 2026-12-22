import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core"
import { expect, test } from "vitest"
import { latestCorporateNumber } from "@open-base/core/external/organization/interface/queries/utils"

test("組織の最新の版で法人番号を読む", () => {
  const query = new SQLiteSyncDialect().sqlToQuery(latestCorporateNumber("organization"))
  expect(query.params).toEqual(["organization"])
  expect(query.sql).toContain("$.corporate_number")
  expect(query.sql).toMatch(/revision.+?=.+?revision/)
})
