import { expect, test } from "vitest"
import { PersonnelWriteFailureAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-write-failure.adapter"
import { unitContext } from "@open-base/core/lib/database/context.test-support"

function isConflict(failure: unknown) {
  return new PersonnelWriteFailureAdapter(unitContext).isConflict(failure)
}

test("公開履歴と人事発令の競合をD1のcause経由でも識別する", () => {
  expect(isConflict(new Error("D1 error", { cause: new Error("company_revision_conflict") }))).toBe(
    true,
  )
  expect(isConflict(new Error("company_resource_revision_conflict"))).toBe(true)
  expect(isConflict(new Error("malformed JSON"))).toBe(true)
  expect(isConflict(new Error("company_workforce_reference_period_conflict"))).toBe(false)
  expect(isConflict(new Error("network unavailable"))).toBe(false)
  const cyclic = new Error("cycle")
  cyclic.cause = cyclic
  expect(isConflict(cyclic)).toBe(false)
})
