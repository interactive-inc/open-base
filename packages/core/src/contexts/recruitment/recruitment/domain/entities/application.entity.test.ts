import { ApplicationError, ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import type { SystemProposalView } from "@open-base/core/approval/workflow/domain/values/system-proposal-view.value"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import { ApplicationEntity } from "@open-base/core/recruitment/recruitment/domain/entities/application.entity"
import { PostingEntity } from "@open-base/core/recruitment/recruitment/domain/entities/posting.entity"
import { PostingChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/posting-change.value"
import { ApplicationChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/application-change.value"
import {
  applied,
  conditions,
  interviewer,
  next,
  posting,
  selector,
} from "@open-base/core/recruitment/recruitment/test/recruitment-command.test-support"

const proposer = crypto.randomUUID()
type Fields = ConstructorParameters<typeof ApplicationChangeValue>[0]

/** 求人の版。`revision` は版の番号。 */
const postingOf = (fields: Partial<typeof posting> = {}, revision = 1) =>
  new PostingEntity({
    version: new PostingChangeValue({ ...posting, ...fields, expected_revision: revision - 1 }),
  })

const context: Parameters<typeof ApplicationEntity.open>[1] = {
  accountId: proposer,
  employeeId: selector,
  posting: postingOf(),
  shown: postingOf(),
  approval: null,
}

/** 前の版があれば次の版を、無ければ最初の版を足す。 */
function attempt(previous: ApplicationEntity | null, fields: Fields, selection = context) {
  const command = new ApplicationChangeValue(fields)

  return previous ? previous.change(command, selection) : ApplicationEntity.open(command, selection)
}

function apply(
  previous: ApplicationEntity | null,
  fields: Fields,
  overrides: Partial<typeof context> = {},
) {
  const result = attempt(previous, fields, { ...context, ...overrides })

  if (result instanceof ApplicationError) {
    throw result
  }

  return result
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
    snapshot = apply(snapshot, next(snapshot.version, { type: "advanced" }, { stage }))
  }
  return snapshot
}

const offer = { conditions, starts_on: "2026-10-01", response_due_on: "2026-07-15" }

test("受付は開いた求人の最新の版と最初の段階で、選考に関わる人だけが記録する", () => {
  const first = apply(null, applied)
  expect(first.eraseDueOn).toBeNull()
  expect(first.proposedBy).toBeNull()
  const failure = (fields: Fields, overrides: Partial<typeof context> = {}) =>
    attempt(null, fields, { ...context, ...overrides })
  expect(failure(applied, { employeeId: crypto.randomUUID() })).toMatchObject({
    constructor: ForbiddenError,
    code: "recruitment_selector_required",
  })
  expect(
    failure(applied, { posting: postingOf({ status: "closed", change: { type: "closed" } }, 2) }),
  ).toMatchObject({ constructor: ConflictError, code: "recruitment_posting_closed" })
  expect(failure({ ...applied, stage: "Interview" })).toMatchObject({
    constructor: ConflictError,
    code: "invalid_recruitment_application_transition",
  })
  expect(failure(applied, { posting: postingOf({}, 2) })).toMatchObject({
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
    expect(() => new ApplicationChangeValue({ ...applied, ...invalid } as Fields)).toThrow()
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
    next(first.version, { type: "evaluated" }, { evaluations: [evaluation] }),
    { employeeId: interviewer },
  )
  expect(evaluated.version.evaluations).toEqual([evaluation])
  for (const [evaluations, employeeId] of [
    [[evaluation], selector],
    [[{ ...evaluation, stage: "Interview" }], interviewer],
    [[evaluation, evaluation], interviewer],
  ] as const) {
    expect(
      attempt(
        first,
        next(first.version, { type: "evaluated" }, { evaluations: [...evaluations] }),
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
    attempt(
      evaluated,
      next(evaluated.version, { type: "advanced" }, { stage: "Final interview" }),
      context,
    ),
  ).toMatchObject({
    constructor: ConflictError,
    code: "invalid_recruitment_application_transition",
  })
  const advanced = apply(
    evaluated,
    next(evaluated.version, { type: "advanced" }, { stage: "Interview" }),
  )
  expect(advanced.version.evaluations).toEqual([evaluation])
})

test("不採用は選考を終えた日から求人の日数で消去の期限を決め、訂正で日を変えると期限も変わる", () => {
  const first = apply(null, applied)
  const rejected = apply(
    first,
    next(first.version, { type: "rejected" }, { status: "rejected", closed_on: "2026-06-10" }),
  )
  expect(rejected.eraseDueOn).toBe("2026-12-07")
  const renamed = apply(
    rejected,
    next(
      rejected.version,
      { type: "corrected" },
      { candidate: { ...applied.candidate, name: "Fixed" } },
    ),
    { posting: postingOf({ retention_days: 30 }, 2) },
  )
  expect(renamed.eraseDueOn).toBe("2026-12-07")
  const moved = apply(
    renamed,
    next(renamed.version, { type: "corrected" }, { closed_on: "2026-06-12" }),
    {
      posting: postingOf({ retention_days: 30 }, 2),
    },
  )
  expect(moved.eraseDueOn).toBe("2026-07-12")
  expect(
    attempt(moved, next(moved.version, { type: "corrected" }, { stage: "Interview" }), context),
  ).toMatchObject({
    constructor: ConflictError,
    code: "invalid_recruitment_application_transition",
  })
  expect(attempt(moved, next(moved.version, { type: "corrected" }), context)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_recruitment_application_transition",
  })
})

test("内定は最後の段階の案を承認した申請でだけ出し、条件の差を版に残す", () => {
  const first = apply(null, applied)
  expect(
    attempt(
      first,
      next(first.version, { type: "offer_proposed" }, { status: "offer_proposed", offer }),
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
    next(ready.version, { type: "offer_proposed" }, { status: "offer_proposed", offer: changed }),
  )
  expect(proposed.proposedBy).toBe(proposer)
  expect(proposed.conditionDifferences).toEqual(["wages"])
  const payload = proposed.approvalPayload!
  expect(payload).toMatchObject({ application_id: applied.id, application_revision: 4 })
  expect(payload.offer_terms).not.toContain(applied.candidate.name)
  const offered = next(
    proposed.version,
    { type: "offered", application_number: 9 },
    { status: "offered" },
  )
  expect(attempt(proposed, offered, context)).toMatchObject({
    constructor: ConflictError,
    code: "recruitment_offer_approval_invalid",
  })
  expect(
    attempt(proposed, offered, {
      ...context,
      approval: approvalFor({ ...payload, application_revision: 3 }),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "recruitment_offer_approval_invalid" })
  const made = apply(proposed, offered, { approval: approvalFor(payload) })
  expect(made.approval).toEqual({ application_number: 9, offer_revision: 4 })
  const cancelled = apply(
    made,
    next(
      made.version,
      { type: "cancelled" },
      { status: "cancelled", closed_on: "2026-07-09", reason: "条件の変更" },
    ),
  )
  expect(cancelled.approval).toEqual(made.approval)
  expect(cancelled.version.reason).toBe("条件の変更")
  expect(cancelled.eraseDueOn).toBeTruthy()
  const accepted = apply(
    made,
    next(
      made.version,
      { type: "responded" },
      { status: "accepted", response: { answer: "accepted", responded_on: "2026-07-10" } },
    ),
  )
  const employee = crypto.randomUUID()
  const handed = apply(
    accepted,
    next(
      accepted.version,
      { type: "handed_over" },
      { status: "handed_over", handover: { employee_id: employee, handed_over_on: "2026-07-11" } },
    ),
  )
  expect(handed.approval).toEqual(made.approval)
  expect(
    attempt(
      handed,
      next(
        handed.version,
        { type: "handed_over" },
        { candidate: { ...applied.candidate, name: "Other" } },
      ),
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
    next(ready.version, { type: "offer_proposed" }, { status: "offer_proposed", offer }),
  )
  const made = apply(
    proposed,
    next(proposed.version, { type: "offered", application_number: 9 }, { status: "offered" }),
    { approval: approvalFor(proposed.approvalPayload!) },
  )
  const response = { answer: "declined", responded_on: "2026-07-12" } as const
  expect(
    () =>
      new ApplicationChangeValue(
        next(
          made.version,
          { type: "responded" },
          { status: "declined", response, closed_on: null },
        ),
      ),
  ).toThrow()
  const declined = apply(
    made,
    next(
      made.version,
      { type: "responded" },
      { status: "declined", response, closed_on: "2026-07-12" },
    ),
  )
  expect(declined.eraseDueOn).toBe("2027-01-08")
  const withdrawn = apply(
    made,
    next(made.version, { type: "withdrawn" }, { status: "withdrawn", closed_on: "2026-07-05" }),
  )
  expect(withdrawn.eraseDueOn).toBe("2027-01-01")
})
