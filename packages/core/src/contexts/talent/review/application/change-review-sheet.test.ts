import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ReviewSession } from "@open-base/core/talent/review/interface/ports/review-context"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { ReviewWorkflowAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-workflow.adapter"
import { expect, test } from "vitest"
import { ChangeReviewSheet } from "@open-base/core/talent/review/application/change-review-sheet"
import { ReviewSheetEntity } from "@open-base/core/talent/review/domain/entities/review-sheet.entity"
import { ReviewError } from "@open-base/core/talent/review/domain/errors"

const at = "2026-10-01T00:00:00.000Z"
const owner = crypto.randomUUID()
const goal = { id: crypto.randomUUID(), title: "目標", success_criteria: "完了条件", weight: 100 }
const sheet = ReviewSheetEntity.create(
  {
    id: crypto.randomUUID(),
    cycle_id: crypto.randomUUID(),
    owner_account_id: owner,
    employee_id: crypto.randomUUID(),
    goals: [goal],
  },
  at,
)
const command = {
  idempotencyKey: crypto.randomUUID(),
  digest: "digest",
  reason: "提出",
  operation: "submit_goals",
  detail: {},
}
const input = { operation: "submit_goals" as const, expected_revision: 1, reason: "提出" }

const previous = {
  id: sheet.id,
  cycle_id: sheet.cycleId,
  owner_account_id: owner,
  employee_id: sheet.employeeId,
  revision: sheet.revision,
  status: sheet.status,
  goals: sheet.goals,
  evaluation_policy: sheet.evaluationPolicy,
  self_assessments: sheet.selfAssessments,
  approval: sheet.approval,
  created_at: sheet.createdAt,
  updated_at: sheet.updatedAt,
}

function service(reveal: () => Promise<unknown>) {
  const verified: unknown[][] = []
  const c = {} as Context
  const repository = new ReviewSheetRepository(c)
  repository.find = async () => sheet
  repository.replay = async () => previous
  repository.verify = async (guards) => {
    verified.push([...guards])
  }
  repository.guard = () => ({}) as D1PreparedStatement
  const access = new ReviewAccessAdapter(c)
  access.prepare = async () => ({ permissions: new Set<string>(), guards: [] })
  access.revealReplay = async () => {
    await reveal()
    return { sheet, guards: [] }
  }
  const change = new ChangeReviewSheet(c, {
    reviewSheetRepository: repository,
    reviewWorkflowAdapter: new ReviewWorkflowAdapter(c),
    reviewAccessAdapter: access,
    session: { actor: { accountId: owner }, now: () => new Date(at) } as ReviewSession,
  })
  return { change, verified }
}

test("同じ冪等キーの再送は、今もシートを読めることを確かめてから前の結果を返す", async () => {
  const allowed = service(async () => {})
  expect(await allowed.change.execute({ ...input, id: sheet.id, command })).toEqual(previous)
  expect(allowed.verified).toHaveLength(1)
  const refused = service(async () => {
    throw new ReviewError(404, "sheet_not_found")
  })
  await expect(refused.change.execute({ ...input, id: sheet.id, command })).rejects.toMatchObject({
    status: 404,
    code: "sheet_not_found",
  })
  expect(refused.verified).toEqual([])
})
