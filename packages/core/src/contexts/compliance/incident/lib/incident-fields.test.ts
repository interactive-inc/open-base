import { incidentFields } from "@open-base/core/compliance/incident/lib/incident-fields"
import { expect, test } from "vitest"

test("根拠の重複は参照元の種類と識別子の組み合わせで判定する", () => {
  const audit = { type: "audit_event", id: "abc" }
  expect(
    incidentFields.evidence.safeParse([audit, { id: "abc", type: "audit_event" }]).success,
  ).toBe(false)
  expect(
    incidentFields.evidence.safeParse([audit, { id: "abc", type: "observability" }]).success,
  ).toBe(true)
  expect(incidentFields.evidence.safeParse([{ ...audit, id: "a b" }]).success).toBe(false)
})
