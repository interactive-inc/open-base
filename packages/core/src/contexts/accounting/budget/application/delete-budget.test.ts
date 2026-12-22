import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { BudgetSnapshot } from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import { draftOf, drafter } from "@open-base/core/accounting/budget/test/budget.test-support"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import { expect, test } from "vitest"
import { DeleteBudget } from "@open-base/core/accounting/budget/application/delete-budget"

type Latest = Readonly<{
  revision: number
  status: "draft" | "cancelled"
  confirmation: BudgetSnapshot["confirmation"]
}>
type Outcome = Awaited<ReturnType<BudgetRepository["delete"]>>

/** 最新の版だけを返し、消す文を流したかを数える予算の台帳。 */
function budgets(latest: Latest | null, outcome: Outcome = { id: "x", deleted_revisions: 1 }) {
  const calls: unknown[] = []
  return {
    calls,
    budgetRepository: repositoryFake(BudgetRepository, {
      find: async () =>
        latest && {
          chosen: null,
          latest: {
            revision: latest.revision,
            snapshot: {
              ...draftOf({
                id,
                expected_revision: latest.revision - 1,
                change: { type: latest.status === "draft" ? "drafted" : "cancelled" },
              }),
              drafted_by: drafter,
              total_yen: 2250000,
              status: latest.status,
              confirmation: latest.confirmation,
            },
          },
        },
      delete: async (command: unknown) => {
        calls.push(command)
        return outcome
      },
    }),
  }
}

const id = crypto.randomUUID()

test("一度も確定していない予算は読んだ版で消し、確定した予算は補正の下書きでも消さない", async () => {
  const draft = budgets({ revision: 2, status: "draft", confirmation: null })
  expect(
    await new DeleteBudget(unitContext, draft).execute({ id, expected_revision: 1 }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_revision_conflict" })
  expect(draft.calls).toEqual([])
  expect(await new DeleteBudget(unitContext, draft).execute({ id, expected_revision: 2 })).toEqual({
    id: "x",
    deleted_revisions: 1,
  })
  const cancelled = budgets({ revision: 2, status: "cancelled", confirmation: null })
  expect(
    await new DeleteBudget(unitContext, cancelled).execute({ id, expected_revision: 2 }),
  ).toMatchObject({
    id: "x",
  })
  const amended = budgets({
    revision: 4,
    status: "draft",
    confirmation: { revision: 3, application_number: 7, organization_unit: null },
  })
  expect(
    await new DeleteBudget(unitContext, amended).execute({ id, expected_revision: 4 }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_confirmed_retained" })
  expect(amended.calls).toEqual([])
  expect(
    await new DeleteBudget(unitContext, budgets(null)).execute({ id, expected_revision: 1 }),
  ).toMatchObject({ constructor: NotFoundError, code: "budget_unavailable" })
})

test("消す文が断った理由を予算の言葉に直す", async () => {
  const draft: Latest = { revision: 1, status: "draft", confirmation: null }
  const run = (outcome: Outcome) =>
    new DeleteBudget(unitContext, budgets(draft, outcome)).execute({ id, expected_revision: 1 })
  expect(await run(new NotFoundError("catalog_record_unavailable"))).toMatchObject({
    constructor: NotFoundError,
    code: "budget_unavailable",
  })
  expect(await run(new ConflictError("catalog_record_referenced"))).toMatchObject({
    constructor: ConflictError,
    code: "budget_confirmed_retained",
  })
  expect(await run(new ConflictError("catalog_revision_conflict"))).toMatchObject({
    constructor: ConflictError,
    code: "budget_revision_conflict",
  })
})
