import { expect, test } from "vitest"
import { personRevision } from "@open-base/core/external/person/interface/queries/utils"

test("人物の識別子と指定の版を両方照合する", () => {
  const query = personRevision("person", 7).toSQL()
  expect(query.params).toEqual(["person", 7])
  expect(query.sql).toContain("revision")
})
