import { ApplicationError, ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  ApplicationEntity,
  type ApplicationContext,
  type ApplicationSnapshot,
} from "@open-base/core/talent/recruitment/domain/entities/application.entity"
import { ApplicationChangeValue } from "@open-base/core/talent/recruitment/domain/values/application-change.value"
import {
  applied,
  conditions,
  interviewer,
  next,
  posting,
  selector,
} from "@open-base/core/talent/recruitment/test/recruitment-command.test-support"

const proposer = crypto.randomUUID()
const context: ApplicationContext = {
  accountId: proposer,
  employeeId: selector,
  posting: { snapshot: posting, revision: 1 },
  shown: posting,
  approval: null,
}

function apply(
  previous: ApplicationSnapshot | null,
  command: Readonly<ApplicationChangeValue>,
  overrides: Partial<ApplicationContext> = {},
) {
  const result = ApplicationEntity.change(previous, command, { ...context, ...overrides })
  if (result instanceof ApplicationError) {
    throw result
  }
  return {
    id: result.id,
    expected_revision: result.baseRevision,
    posting_id: result.postingId,
    posting_revision: result.postingRevision,
    candidate_id: result.candidateId,
    candidate: result.candidate,
    applied_on: result.appliedOn,
    stage: result.stage,
    status: result.status,
    evaluations: result.evaluations,
    offer: result.offer,
    response: result.response,
    closed_on: result.closedOn,
    handover: result.handover,
    change: result.change,
    reason: result.reason,
    proposed_by: result.proposedBy,
    approval: result.approval,
    condition_differences: result.conditionDifferences,
    erase_due_on: result.eraseDueOn,
  }
}

function submissionFor(body: Record<string, string | number>, decider = crypto.randomUUID()) {
  const proposal = {
    number: 9,
    status: "approved",
    lastTaskOutcome: "approved",
    createdByAccountId: proposer,
    createdAt: new Date("2026-07-02T00:00:00Z"),
    procedureKey: "offer_review",
    procedureRevision: 1,
    bodyJson: JSON.stringify(body),
    lastTaskKey: "review",
    lastTaskRound: 1,
  } as unknown as SystemProposalView
  return {
    proposal,
    decisions: [
      {
        taskKey: "review",
        round: 1,
        action: "approve",
        actorAccountId: decider,
        representedAccountId: decider,
      },
    ],
  }
}

/** `submissionFor` の申請を、業務の版へ使える承認として確かめる。 */
function approvalFor(body: Record<string, string | number>, decider = crypto.randomUUID()) {
  const approval = ApprovedSubmission.verify({
    submission: submissionFor(body, decider),
    procedure: "offer_review@1",
    author: proposer,
    submittedAt: "2026-07-01T00:00:00Z",
  })

  if (approval instanceof ApplicationError) {
    throw approval
  }

  return approval
}

function finalStage() {
  let snapshot = apply(null, applied)
  for (const stage of ["Interview", "Final interview"]) {
    snapshot = apply(snapshot, next(snapshot, { type: "advanced" }, { stage }))
  }
  return snapshot
}

const offer = { conditions, starts_on: "2026-10-01", response_due_on: "2026-07-15" }

test("受付は開いた求人の最新の版と最初の段階で、選考に関わる人だけが記録する", () => {
  const first = apply(null, applied)
  expect(first.erase_due_on).toBeNull()
  expect(first.proposed_by).toBeNull()
  const failure = (
    command: Readonly<ApplicationChangeValue>,
    overrides: Partial<ApplicationContext> = {},
  ) => ApplicationEntity.change(null, command, { ...context, ...overrides })
  expect(failure(applied, { employeeId: crypto.randomUUID() })).toMatchObject({
    constructor: ForbiddenError,
    code: "recruitment_selector_required",
  })
  expect(
    failure(applied, { posting: { snapshot: { ...posting, status: "closed" }, revision: 2 } }),
  ).toMatchObject({ constructor: ConflictError, code: "recruitment_posting_closed" })
  expect(failure({ ...applied, stage: "Interview" })).toMatchObject({
    constructor: ConflictError,
    code: "invalid_recruitment_application_transition",
  })
  expect(failure(applied, { posting: { snapshot: posting, revision: 2 } })).toMatchObject({
    constructor: ConflictError,
    code: "invalid_recruitment_application_transition",
  })
  expect(failure({ ...applied, expected_revision: 1 })).toMatchObject({
    constructor: ConflictError,
    code: "recruitment_application_revision_conflict",
  })
})

test("法令が収集を禁じる項目の欄を持たず、自由記述の個人番号を拒否する", () => {
  for (const invalid of [
    { candidate: { ...applied.candidate, religion: "Example" } },
    { candidate: { ...applied.candidate, note: "Number 1234 5678 9012" } },
    { candidate: { ...applied.candidate, note: "123456789012" } },
    { gender: "Example" },
    { status: "offered" },
  ]) {
    expect(
      () => new ApplicationChangeValue({ ...applied, ...invalid } as ApplicationChangeValue),
    ).toThrow()
  }
  expect(
    new ApplicationChangeValue({
      ...applied,
      candidate: { ...applied.candidate, note: "Phone 090-1234-5678" },
    }).candidate.note,
  ).toBe("Phone 090-1234-5678")
})

test("評価は今の段階に評価した本人の名前で一件ずつ足し、段階は順に進める", () => {
  const first = apply(null, applied)
  const evaluation = {
    stage: "Documents",
    evaluator_id: interviewer,
    recommendation: "advance",
    comment: "Clear writing",
    evaluated_on: "2026-06-02",
  } as const
  const evaluated = apply(
    first,
    next(first, { type: "evaluated" }, { evaluations: [evaluation] }),
    { employeeId: interviewer },
  )
  expect(evaluated.evaluations).toEqual([evaluation])
  for (const [evaluations, employeeId] of [
    [[evaluation], selector],
    [[{ ...evaluation, stage: "Interview" }], interviewer],
    [[evaluation, evaluation], interviewer],
  ] as const) {
    expect(
      ApplicationEntity.change(
        first,
        next(first, { type: "evaluated" }, { evaluations: [...evaluations] }),
        {
          ...context,
          employeeId,
        },
      ),
    ).toMatchObject({
      constructor: ConflictError,
      code: "invalid_recruitment_application_transition",
    })
  }
  expect(
    ApplicationEntity.change(
      evaluated,
      next(evaluated, { type: "advanced" }, { stage: "Final interview" }),
      context,
    ),
  ).toMatchObject({
    constructor: ConflictError,
    code: "invalid_recruitment_application_transition",
  })
  const advanced = apply(evaluated, next(evaluated, { type: "advanced" }, { stage: "Interview" }))
  expect(advanced.evaluations).toEqual([evaluation])
})

test("不採用は選考を終えた日から求人の日数で消去の期限を決め、訂正で日を変えると期限も変わる", () => {
  const first = apply(null, applied)
  const rejected = apply(
    first,
    next(first, { type: "rejected" }, { status: "rejected", closed_on: "2026-06-10" }),
  )
  expect(rejected.erase_due_on).toBe("2026-12-07")
  const renamed = apply(
    rejected,
    next(rejected, { type: "corrected" }, { candidate: { ...applied.candidate, name: "Fixed" } }),
    { posting: { snapshot: { ...posting, retention_days: 30 }, revision: 2 } },
  )
  expect(renamed.erase_due_on).toBe("2026-12-07")
  const moved = apply(renamed, next(renamed, { type: "corrected" }, { closed_on: "2026-06-12" }), {
    posting: { snapshot: { ...posting, retention_days: 30 }, revision: 2 },
  })
  expect(moved.erase_due_on).toBe("2026-07-12")
  expect(
    ApplicationEntity.change(
      moved,
      next(moved, { type: "corrected" }, { stage: "Interview" }),
      context,
    ),
  ).toMatchObject({
    constructor: ConflictError,
    code: "invalid_recruitment_application_transition",
  })
  expect(
    ApplicationEntity.change(moved, next(moved, { type: "corrected" }), context),
  ).toMatchObject({
    constructor: ConflictError,
    code: "invalid_recruitment_application_transition",
  })
})

test("内定は最後の段階の案を承認した申請でだけ出し、条件の差を版に残す", () => {
  const first = apply(null, applied)
  expect(
    ApplicationEntity.change(
      first,
      next(first, { type: "offer_proposed" }, { status: "offer_proposed", offer }),
      context,
    ),
  ).toMatchObject({
    constructor: ConflictError,
    code: "invalid_recruitment_application_transition",
  })
  const ready = finalStage()
  const changed = { ...offer, conditions: { ...conditions, wages: "Monthly salary of 260000 yen" } }
  const proposed = apply(
    ready,
    next(ready, { type: "offer_proposed" }, { status: "offer_proposed", offer: changed }),
  )
  expect(proposed.proposed_by).toBe(proposer)
  expect(proposed.condition_differences).toEqual(["wages"])
  const payload = ApplicationEntity.approvalPayload(proposed)!
  expect(payload).toMatchObject({ application_id: applied.id, application_revision: 4 })
  expect(payload.offer_terms).not.toContain(applied.candidate.name)
  const offered = next(proposed, { type: "offered", application_number: 9 }, { status: "offered" })
  expect(ApplicationEntity.change(proposed, offered, context)).toMatchObject({
    constructor: ConflictError,
    code: "recruitment_offer_approval_invalid",
  })
  expect(
    ApplicationEntity.change(proposed, offered, {
      ...context,
      approval: approvalFor({ ...payload, application_revision: 3 }),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "recruitment_offer_approval_invalid" })
  const made = apply(proposed, offered, { approval: approvalFor(payload) })
  expect(made.approval).toEqual({ application_number: 9, offer_revision: 4 })
  const accepted = apply(
    made,
    next(
      made,
      { type: "responded" },
      { status: "accepted", response: { answer: "accepted", responded_on: "2026-07-10" } },
    ),
  )
  const employee = crypto.randomUUID()
  const handed = apply(
    accepted,
    next(
      accepted,
      { type: "handed_over" },
      { status: "handed_over", handover: { employee_id: employee, handed_over_on: "2026-07-11" } },
    ),
  )
  expect(handed.approval).toEqual(made.approval)
  expect(
    ApplicationEntity.change(
      handed,
      next(handed, { type: "handed_over" }, { candidate: { ...applied.candidate, name: "Other" } }),
      context,
    ),
  ).toMatchObject({
    constructor: ConflictError,
    code: "invalid_recruitment_application_transition",
  })
})

test("内定を辞退した候補者は辞退の日を選考を終えた日にし、承諾の前の取下げも記録できる", () => {
  const ready = finalStage()
  const proposed = apply(
    ready,
    next(ready, { type: "offer_proposed" }, { status: "offer_proposed", offer }),
  )
  const made = apply(
    proposed,
    next(proposed, { type: "offered", application_number: 9 }, { status: "offered" }),
    { approval: approvalFor(ApplicationEntity.approvalPayload(proposed)!) },
  )
  const response = { answer: "declined", responded_on: "2026-07-12" } as const
  expect(
    () =>
      new ApplicationChangeValue(
        next(made, { type: "responded" }, { status: "declined", response, closed_on: null }),
      ),
  ).toThrow()
  const declined = apply(
    made,
    next(made, { type: "responded" }, { status: "declined", response, closed_on: "2026-07-12" }),
  )
  expect(declined.erase_due_on).toBe("2027-01-08")
  const withdrawn = apply(
    made,
    next(made, { type: "withdrawn" }, { status: "withdrawn", closed_on: "2026-07-05" }),
  )
  expect(withdrawn.erase_due_on).toBe("2027-01-01")
})
