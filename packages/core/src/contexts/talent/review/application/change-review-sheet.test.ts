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

function service(reveal: () => Promise<unknown>) {
  const verified: unknown[][] = []
  const change = new ChangeReviewSheet({
    repository: {
      find: async () => sheet,
      replay: async () => sheet.data,
      save: async () => sheet.data,
      verify: async (guards) => {
        verified.push([...guards])
      },
      guard: () => ({}) as D1PreparedStatement,
    },
    workflow: {
      submit: async () => {
        throw new Error("not replayed")
      },
      decide: async () => sheet.data,
      cancel: async () => sheet.data,
    },
    access: {
      prepare: async () => ({ permissions: new Set<string>(), guards: [] }),
      revealReplay: async () => {
        await reveal()
        return { sheet, guards: [] }
      },
    },
    accountId: owner,
    now: () => new Date(at),
  })
  return { change, verified }
}

test("同じ冪等キーの再送は、今もシートを読めることを確かめてから前の結果を返す", async () => {
  const allowed = service(async () => {})
  expect(await allowed.change.run(sheet.data.id, input, command)).toEqual(sheet.data)
  expect(allowed.verified).toHaveLength(1)
  const refused = service(async () => {
    throw new ReviewError(404, "sheet_not_found")
  })
  await expect(refused.change.run(sheet.data.id, input, command)).rejects.toMatchObject({
    status: 404,
    code: "sheet_not_found",
  })
  expect(refused.verified).toEqual([])
})
