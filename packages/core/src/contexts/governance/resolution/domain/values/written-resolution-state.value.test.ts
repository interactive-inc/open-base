import { expect, test } from "vitest"
import { writtenResolutionState } from "@open-base/core/governance/resolution/domain/values/written-resolution-state.value"

const proposal = {
  status: "proposed" as const,
  targets: [
    { id: "t1", kind: "director" as const, office_assignment_id: "appointment:1" },
    { id: "t2", kind: "director" as const, office_assignment_id: "appointment:2" },
  ],
  auditors: [{ id: "a1", office_assignment_id: "appointment:3" }],
}
const dateOf = (instant: string) =>
  new Date(Date.parse(instant) + 9 * 3_600_000).toISOString().slice(0, 10)

test("全員の同意がそろうまでは決議にせず、そろったら最後に届いた同意の日時を決議の日時にする", () => {
  const first = {
    target_id: "t1",
    kind: "consent" as const,
    declared_at: "2027-06-30T23:30:00+09:00",
  }
  expect(writtenResolutionState(proposal, [first], dateOf)).toEqual({
    status: "pending",
    missing: ["t2"],
  })
  // 後から記録しても、届いた日時が早い同意は決議の日時にしない。
  const last = {
    target_id: "t2",
    kind: "consent" as const,
    declared_at: "2027-07-01T00:10:00+09:00",
  }
  expect(writtenResolutionState(proposal, [last, first], dateOf)).toEqual({
    status: "resolved",
    resolved_at: "2027-07-01T00:10:00+09:00",
    resolved_on: "2027-07-01",
    retention: [
      { document: "written_consents", place: "head_office", years: 10, keep_until: "2037-07-01" },
    ],
  })
})

test("監査役の異議と取り下げは決議にしない", () => {
  const consents = [
    { target_id: "t1", kind: "consent" as const, declared_at: "2027-06-30T10:00:00+09:00" },
    { target_id: "t2", kind: "consent" as const, declared_at: "2027-06-30T11:00:00+09:00" },
    { target_id: "a1", kind: "objection" as const, declared_at: "2027-06-30T09:00:00+09:00" },
  ]
  expect(writtenResolutionState(proposal, consents, dateOf)).toEqual({
    status: "objected",
    objected_by: ["a1"],
  })
  expect(writtenResolutionState({ ...proposal, status: "withdrawn" }, consents, dateOf)).toEqual({
    status: "withdrawn",
  })
})
