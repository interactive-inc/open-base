import { expect, test } from "vitest"
import { createSystemCaseId } from "@open-base/core/system/workflow/lib/cases/system-case"

test("案件識別子は UUID のみを受け付ける", () => {
  const id = crypto.randomUUID()
  expect(createSystemCaseId(id)).toBe(id)
  expect(() => createSystemCaseId("unknown")).toThrow()
})
