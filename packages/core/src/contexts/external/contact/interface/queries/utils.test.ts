import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core"
import { expect, test } from "vitest"
import {
  personOwnership,
  usableContact,
} from "@open-base/core/external/contact/interface/queries/utils"

const dialect = new SQLiteSyncDialect()
test("持ち主は連絡先の初版で照合する", () => {
  const query = dialect.sqlToQuery(personOwnership("contact", "person")!)
  expect(query.params).toEqual(["contact", 1, "person"])
  expect(query.sql).toContain("$.owner.person_id")
})

test.each(["person", "organization"] as const)(
  "有効期間と版に加え、%s の参照先を照合する",
  (type) => {
    const day = "2026-04-01"
    const query = dialect.sqlToQuery(
      usableContact({ id: "contact", revision: 3 }, { type, id: "owner" }, day),
    )
    expect(query.params).toEqual(["contact", "owner", "contact", 3, day, day, day])
    expect(query.sql).toContain("$.owner." + type + "_id")
    expect(query.sql).toContain("latest.revision = (SELECT max")
    expect(query.sql).toContain("valid_until")
  },
)
