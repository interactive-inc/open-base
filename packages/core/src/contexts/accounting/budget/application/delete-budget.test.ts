import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { BudgetEntity } from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import {
  confirmedOf,
  drafter,
  nextOf,
  openOf,
  savedOf,
} from "@open-base/core/accounting/budget/test/budget.test-support"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import { expect, test } from "vitest"
import { DeleteBudget } from "@open-base/core/accounting/budget/application/delete-budget"

type Outcome = Awaited<ReturnType<BudgetRepository["delete"]>>

/** 最新の版だけを返し、消す文を流したかを数える予算の台帳。 */
function budgets(
  latest: BudgetEntity | null,
  outcome: Outcome = { id: "x", deleted_revisions: 1 },
) {
  const calls: unknown[] = []
  return {
    calls,
    budgetRepository: repositoryFake(BudgetRepository, {
      find: async () => latest && { chosen: null, latest },
      delete: async (command: unknown) => {
        calls.push(command)
        return outcome
      },
    }),
  }
}

const context = { accountId: drafter, approval: null, organizationUnit: null }

/** 予算に、種類だけを変えた次の版を足す。 */
const changed = (budget: BudgetEntity, type: "drafted" | "cancelled") =>
  savedOf(budget.change(nextOf(budget, { change: { type } }), context))

test("一度も確定していない予算は読んだ版で消し、確定した予算は補正の下書きでも消さない", async () => {
  const latest = changed(openOf(), "drafted")
  const id = latest.id
  const draft = budgets(latest)
  expect(
    await new DeleteBudget(unitContext, draft).execute({ id, expected_revision: 1 }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_revision_conflict" })
  expect(draft.calls).toEqual([])
  expect(await new DeleteBudget(unitContext, draft).execute({ id, expected_revision: 2 })).toEqual({
    id: "x",
    deleted_revisions: 1,
  })
  const cancelled = budgets(changed(openOf(), "cancelled"))
  expect(
    await new DeleteBudget(unitContext, cancelled).execute({ id, expected_revision: 2 }),
  ).toMatchObject({ id: "x" })
  const amended = budgets(changed(confirmedOf(openOf()), "drafted"))
  expect(
    await new DeleteBudget(unitContext, amended).execute({ id, expected_revision: 3 }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_confirmed_retained" })
  expect(amended.calls).toEqual([])
  expect(
    await new DeleteBudget(unitContext, budgets(null)).execute({ id, expected_revision: 1 }),
  ).toMatchObject({ constructor: NotFoundError, code: "budget_not_found" })
})

test("消す文が断った理由を予算の言葉に直す", async () => {
  const draft = openOf()
  const run = (outcome: Outcome) =>
    new DeleteBudget(unitContext, budgets(draft, outcome)).execute({
      id: draft.id,
      expected_revision: 1,
    })
  expect(await run(new NotFoundError("catalog_record_not_found"))).toMatchObject({
    constructor: NotFoundError,
    code: "budget_not_found",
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
