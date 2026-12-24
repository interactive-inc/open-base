import { ApplicationError, ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ReviewSheetEntity } from "@open-base/core/talent/review/domain/entities/review-sheet.entity"

/** 成功した値だけを取り出す。失敗が返ればテストを止める。 */
function succeeded<T>(result: T): Exclude<T, ApplicationError> {
  if (result instanceof ApplicationError) {
    throw result
  }
  return result as Exclude<T, ApplicationError>
}

const at = "2026-10-01T00:00:00.000Z"
const goal = { id: crypto.randomUUID(), title: "目標", success_criteria: "完了条件", weight: 100 }
function sheet() {
  return succeeded(
    ReviewSheetEntity.create(
      {
        id: crypto.randomUUID(),
        cycleId: crypto.randomUUID(),
        ownerAccountId: crypto.randomUUID(),
        employeeId: crypto.randomUUID(),
        goals: [goal],
      },
      at,
    ),
  )
}
test("提出時の重みとIDの一意性を検査し、承認待ちと承認済みの目標を固定する", () => {
  expect(
    succeeded(sheet().reviseGoals([{ ...goal, weight: 50 }], at)).submit("goals", at),
  ).toMatchObject({ constructor: UnprocessableError, code: "goal_weights_must_total_100" })
  expect(sheet().reviseGoals([goal, goal], at)).toMatchObject({
    constructor: UnprocessableError,
    code: "duplicate_goal",
  })
  const pending = succeeded(sheet().submit("goals", at))
  expect(pending.reviseGoals([goal], at)).toMatchObject({
    constructor: ConflictError,
    code: "goals_locked",
  })
  const approved = succeeded(pending.decide("approved", at))
  expect(approved.reviseGoals([goal], at)).toMatchObject({
    constructor: ConflictError,
    code: "goals_locked",
  })
  expect(approved.submit("evaluation", at)).toMatchObject({
    constructor: UnprocessableError,
    code: "assessments_must_cover_each_goal",
  })
})
test("差戻し後だけ目標を訂正し、全目標の自己評価と上長評価を経て確定する", () => {
  const returned = succeeded(succeeded(sheet().submit("goals", at)).decide("returned", at))
  const edited = succeeded(returned.reviseGoals([{ ...goal, title: "修正した目標" }], at))
  const approved = succeeded(succeeded(edited.submit("goals", at)).decide("approved", at))
  const assessments = [{ goal_id: goal.id, score: 4, comment: "根拠", actual: "実績" }]
  expect(approved.selfEvaluate([assessments[0]!, assessments[0]!], at)).toMatchObject({
    constructor: UnprocessableError,
    code: "assessments_must_cover_each_goal",
  })
  const pending = succeeded(
    succeeded(approved.selfEvaluate(assessments, at)).submit("evaluation", at),
  )
  expect(pending.selfEvaluate(assessments, at)).toMatchObject({
    constructor: ConflictError,
    code: "self_assessment_locked",
  })
  const done = succeeded(pending.decide("approved", at))
  expect(done.status).toBe("finalized")
  expect(done.cancel(at)).toMatchObject({ constructor: ConflictError, code: "sheet_closed" })
  expect(done.selfEvaluate(assessments, at)).toMatchObject({
    constructor: ConflictError,
    code: "self_assessment_locked",
  })
})

test("評価の直接呼び出しでも範囲外の点数と空の根拠を拒否する", () => {
  const review = sheet()
  for (const score of [0, 6, 1.5, Number.NaN]) {
    expect(
      review.validateAssessments([{ goal_id: goal.id, score, comment: "根拠" }]),
    ).toMatchObject({ constructor: UnprocessableError, code: "invalid_assessment" })
  }
  expect(review.validateAssessments([{ goal_id: goal.id, score: 4, comment: "  " }])).toMatchObject(
    { constructor: UnprocessableError, code: "invalid_assessment" },
  )
  expect(review.validateAssessments([{ goal_id: goal.id, score: 4, comment: "根拠" }])).toBeNull()
})

test("目標を直した下書きは、前の承認を指さない", () => {
  const approval = {
    number: 1,
    proposal_id: crypto.randomUUID(),
    case_id: crypto.randomUUID(),
    phase: "goals" as const,
  }
  for (const outcome of ["returned", "rejected"] as const) {
    const pending = succeeded(succeeded(sheet().submit("goals", at)).withApproval(approval))
    const decided = succeeded(pending.decide(outcome, at))
    expect(decided.approval).toEqual(approval)
    expect(succeeded(decided.reviseGoals([goal], at)).approval).toBeNull()
  }
})

test("前の承認を指したまま保存した下書きも、承認の無い下書きとして読む", () => {
  const draft = sheet()
  expect(
    succeeded(
      draft.withApproval({
        number: 1,
        proposal_id: crypto.randomUUID(),
        case_id: crypto.randomUUID(),
        phase: "goals",
      }),
    ).approval,
  ).toBeNull()
})
