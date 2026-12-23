import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ApplicationRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/application.repository"
import { PostingRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/posting.repository"
import { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { expect, test } from "vitest"
import { RecordApplication } from "@open-base/core/talent/recruitment/application/record-application"
import {
  ApplicationEntity,
  type ApplicationSnapshot,
} from "@open-base/core/talent/recruitment/domain/entities/application.entity"
import type { ApplicationChangeValue } from "@open-base/core/talent/recruitment/domain/values/application-change.value"
import {
  applied,
  next,
  posting,
  selector,
} from "@open-base/core/talent/recruitment/test/recruitment-command.test-support"

const session = {
  accountId: crypto.randomUUID(),
  employeeId: selector,
  procedure: undefined,
  isHandoverEmployeeKnown: true,
  at: new Date("2026-06-02T00:00:00Z"),
}

function fake(state: {
  replay?: { snapshot: ApplicationSnapshot; revision: number }
  latest?: ApplicationSnapshot
}) {
  const saved: ApplicationSnapshot[] = []
  const context = {
    applicationsRepository: repositoryFake(ApplicationRepository, {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? "2026-06-01T00:00:00Z" : null,
      }),
      save: async (application: ApplicationEntity) => {
        saved.push(toApplicationRecord(application))
        return { id: application.id, revision: application.baseRevision + 1 }
      },
    }),
    postingsRepository: repositoryFake(PostingRepository, {
      read: async (id: string) =>
        id === posting.id ? { latest: { snapshot: posting, revision: 1 }, shown: posting } : null,
    }),
    approval: repositoryFake(VerifyApprovedSubmission, {
      execute: async () => {
        throw new Error("must not authorize")
      },
    }),
  }
  return { context, saved }
}

function snapshotOf(
  previous: ApplicationSnapshot | null,
  command: Readonly<ApplicationChangeValue>,
) {
  const result = ApplicationEntity.change(previous, command, {
    accountId: crypto.randomUUID(),
    employeeId: selector,
    posting: { snapshot: posting, revision: 1 },
    shown: posting,
    approval: null,
  })
  if (result instanceof ApplicationError) {
    throw result
  }
  return toApplicationRecord(result)
}

test("選考に関わる人は応募を受け付けられる", async () => {
  const { context, saved } = fake({})
  expect(
    await new RecordApplication(unitContext, context).execute({
      ...applied,
      key: crypto.randomUUID(),
      ...session,
    }),
  ).toEqual({
    id: applied.id,
    revision: 1,
  })
  expect(saved).toHaveLength(1)
})

test("選考に関わらない人と、無い求人の応募を保存しない", async () => {
  const outsider = fake({})
  expect(
    await new RecordApplication(unitContext, outsider.context).execute({
      ...applied,
      key: crypto.randomUUID(),
      ...session,
      employeeId: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ForbiddenError, code: "recruitment_selector_required" })
  const missing = fake({})
  expect(
    await new RecordApplication(unitContext, missing.context).execute({
      ...applied,
      posting_id: crypto.randomUUID(),
      key: crypto.randomUUID(),
      ...session,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "recruitment_posting_not_found" })
  expect([...outsider.saved, ...missing.saved]).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いと古い版を拒否する", async () => {
  const snapshot = snapshotOf(null, applied)
  const { context, saved } = fake({ replay: { snapshot, revision: 1 } })
  expect(
    await new RecordApplication(unitContext, context).execute({
      ...applied,
      key: "key",
      ...session,
    }),
  ).toEqual({
    id: applied.id,
    revision: 1,
  })
  expect(
    await new RecordApplication(unitContext, context).execute({
      ...applied,
      candidate: { ...applied.candidate, name: "Other" },
      key: "key",
      ...session,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  const stale = fake({ latest: { ...snapshot, expected_revision: 1 } })
  expect(
    await new RecordApplication(unitContext, stale.context).execute({
      ...next(applied, { type: "advanced" }, { stage: "Interview" }),
      key: "k",
      ...session,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "recruitment_application_revision_conflict" })
  expect([...saved, ...stale.saved]).toEqual([])
})

test("引き渡しは従業員台帳にいる従業員だけを指せる", async () => {
  const accepted: ApplicationSnapshot = {
    ...snapshotOf(null, applied),
    expected_revision: 4,
    status: "accepted",
    stage: "Final interview",
    offer: { conditions: posting.conditions, starts_on: "2026-10-01", response_due_on: null },
    response: { answer: "accepted", responded_on: "2026-07-10" },
    change: { type: "responded" },
    proposed_by: crypto.randomUUID(),
    approval: { application_number: 1, offer_revision: 3 },
    condition_differences: [],
  }
  const handover = next(
    accepted,
    { type: "handed_over" },
    {
      status: "handed_over",
      handover: { employee_id: crypto.randomUUID(), handed_over_on: "2026-07-11" },
    },
  )
  const missing = fake({ latest: accepted })
  expect(
    await new RecordApplication(unitContext, missing.context).execute({
      ...handover,
      key: crypto.randomUUID(),
      ...session,
      isHandoverEmployeeKnown: false,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "recruitment_handover_employee_unavailable" })
  const found = fake({ latest: accepted })
  expect(
    await new RecordApplication(unitContext, found.context).execute({
      ...handover,
      key: crypto.randomUUID(),
      ...session,
    }),
  ).toEqual({
    id: applied.id,
    revision: 6,
  })
})

function toApplicationRecord(value: ApplicationEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    posting_id: value.postingId,
    posting_revision: value.postingRevision,
    candidate_id: value.candidateId,
    candidate: value.candidate,
    applied_on: value.appliedOn,
    stage: value.stage,
    status: value.status,
    evaluations: value.evaluations,
    offer: value.offer,
    response: value.response,
    closed_on: value.closedOn,
    handover: value.handover,
    change: value.change,
    reason: value.reason,
    proposed_by: value.proposedBy,
    approval: value.approval,
    condition_differences: value.conditionDifferences,
    erase_due_on: value.eraseDueOn,
  }
}
