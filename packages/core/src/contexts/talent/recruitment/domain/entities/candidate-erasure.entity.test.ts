import { expect, test } from "vitest"
import {
  CandidateErasureEntity,
  candidateEraseDueOn,
  type ErasureTarget,
} from "@open-base/core/talent/recruitment/domain/entities/candidate-erasure.entity"

const closed = (erase_due_on: string): ErasureTarget => ({
  id: crypto.randomUUID(),
  revision: 2,
  status: "rejected",
  erase_due_on,
})
const candidate_id = crypto.randomUUID()

test("候補者の期限は、全ての応募が選考を終えたときの最も遅い期限", () => {
  expect(candidateEraseDueOn([])).toBeNull()
  expect(candidateEraseDueOn([closed("2026-12-01"), closed("2027-01-01")])).toBe("2027-01-01")
  expect(
    candidateEraseDueOn([
      closed("2026-12-01"),
      { id: crypto.randomUUID(), revision: 1, status: "screening", erase_due_on: null },
    ]),
  ).toBeNull()
})

test("期限による消去は期限の後だけ、本人の求めは選考を終えていれば期限の前でも消す", () => {
  const targets = [closed("2026-12-01"), closed("2027-01-01")]
  const plan = (basis: "retention_expired" | "candidate_request", today: string, list = targets) =>
    CandidateErasureEntity.plan({ candidate_id, basis }, list, today)
  expect(plan("retention_expired", "2026-12-31")).toBe("recruitment_erasure_not_due")
  const due = plan("retention_expired", "2027-01-01")
  if (typeof due === "string") throw new Error(due)
  expect(due.applicationIds).toEqual(targets.map((target) => target.id).sort())
  expect(typeof plan("candidate_request", "2026-06-01")).not.toBe("string")
  expect(plan("candidate_request", "2026-06-01", [])).toBe("recruitment_candidate_not_found")
  for (const status of ["screening", "offered", "accepted", "handed_over"] as const)
    expect(
      plan("candidate_request", "2030-01-01", [
        ...targets,
        { id: crypto.randomUUID(), revision: 3, status, erase_due_on: null },
      ]),
    ).toBe("recruitment_candidate_in_selection")
})
