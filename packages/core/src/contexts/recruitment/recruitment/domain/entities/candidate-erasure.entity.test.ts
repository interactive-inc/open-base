import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { CandidateErasureEntity } from "@open-base/core/recruitment/recruitment/domain/entities/candidate-erasure.entity"
import { ApplicationRetentionValue } from "@open-base/core/recruitment/recruitment/domain/values/application-retention.value"
import { ErasureChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/erasure-change.value"

const closed = (erase_due_on: string) =>
  new ApplicationRetentionValue({
    id: crypto.randomUUID(),
    revision: 2,
    status: "rejected",
    erase_due_on,
  })
const candidate_id = crypto.randomUUID()

const dueOn = (applications: readonly ApplicationRetentionValue[]) =>
  new CandidateErasureEntity({
    version: new ErasureChangeValue({ candidate_id, basis: "retention_expired" }),
    applications,
  }).dueOn

test("候補者の期限は、全ての応募が選考を終えたときの最も遅い期限", () => {
  expect(dueOn([])).toBeNull()
  expect(dueOn([closed("2026-12-01"), closed("2027-01-01")])).toBe("2027-01-01")
  expect(
    dueOn([
      closed("2026-12-01"),
      new ApplicationRetentionValue({
        id: crypto.randomUUID(),
        revision: 1,
        status: "screening",
        erase_due_on: null,
      }),
    ]),
  ).toBeNull()
})

test("期限による消去は期限の後だけ、本人の求めは選考を終えていれば期限の前でも消す", () => {
  const targets = [closed("2026-12-01"), closed("2027-01-01")]
  const plan = (basis: "retention_expired" | "candidate_request", today: string, list = targets) =>
    CandidateErasureEntity.plan(new ErasureChangeValue({ candidate_id, basis }), list, today)
  expect(plan("retention_expired", "2026-12-31")).toMatchObject({
    constructor: ConflictError,
    code: "recruitment_erasure_not_due",
  })
  const due = plan("retention_expired", "2027-01-01")
  if (due instanceof ApplicationError) {
    throw due
  }
  expect(due.applicationIds).toEqual(targets.map((target) => target.id).sort())
  expect(plan("candidate_request", "2026-06-01")).toBeInstanceOf(CandidateErasureEntity)
  expect(plan("candidate_request", "2026-06-01", [])).toMatchObject({
    constructor: NotFoundError,
    code: "recruitment_candidate_not_found",
  })
  for (const status of ["screening", "offered", "accepted", "handed_over"] as const) {
    expect(
      plan("candidate_request", "2030-01-01", [
        ...targets,
        new ApplicationRetentionValue({
          id: crypto.randomUUID(),
          revision: 3,
          status,
          erase_due_on: null,
        }),
      ]),
    ).toMatchObject({ constructor: ConflictError, code: "recruitment_candidate_in_selection" })
  }
})
