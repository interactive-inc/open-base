import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import { expect, test } from "vitest"
import { ReadPostedAccountTotals } from "@open-base/core/accounting/journal/interface/queries/read-posted-account-totals"
import { ReadBudgetVariance } from "@open-base/core/accounting/budget/interface/queries/read-budget-variance"
import type { BudgetEntity } from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import {
  confirmedOf,
  draftOf,
  drafter,
  nextOf,
  openOf,
  sales,
  savedOf,
  supplies,
  unitId,
} from "@open-base/core/accounting/budget/test/budget.test-support"

/** 確定した予算に足した補正の下書き。 */
const amended = (budget: BudgetEntity) =>
  savedOf(
    budget.change(nextOf(budget, { change: { type: "drafted" } }), {
      accountId: drafter,
      approval: null,
      organizationUnit: null,
    }),
  )

const asOf = "2027-05-10T00:00:00.000Z"

function fake(latest: BudgetEntity | null, chosen: BudgetEntity | null) {
  const reads: unknown[] = []
  const finds: Array<number | undefined> = []
  const budgetRepository = repositoryFake(BudgetRepository, {
    find: async (_id: string, revision: number | undefined) => {
      finds.push(revision)
      return latest ? { latest, chosen } : null
    },
  })
  const readPostedAccountTotals = repositoryFake(ReadPostedAccountTotals, {
    execute: async (input) => {
      reads.push(input)
      return {
        accounts: [
          {
            id: sales,
            revision: 1,
            code: "400",
            name: "Sales",
            normal_side: "credit",
            status: "active",
          },
          {
            id: supplies,
            revision: 1,
            code: "500",
            name: "Supplies",
            normal_side: "debit",
            status: "active",
          },
        ],
        closed_months: ["2027-04"],
        totals: [],
        last_posting_number: null,
      }
    },
  })
  return {
    query: new ReadBudgetVariance(unitContext, budgetRepository, readPostedAccountTotals),
    reads,
    finds,
  }
}

test("最後に確定した版の科目と年度の月で実績を読み、補正の下書きは比べない", async () => {
  const draft = openOf()
  const confirmed = confirmedOf(draft)
  const amendment = amended(confirmed)
  const { query, reads, finds } = fake(amendment, confirmed)
  const result = await query.execute({ asOf, id: confirmed.id, revision: undefined })
  if (result instanceof ApplicationError) {
    throw result
  }
  expect(result.budget.revision).toBe(2)
  expect(finds).toEqual([undefined])
  expect(reads).toEqual([
    {
      accountIds: [sales, supplies],
      months: expect.arrayContaining(["2027-04", "2028-03"]) as unknown,
    },
  ])
})

test("無い予算と未確定の版は実績を読まず、組織の予算は全社の実績を拒否する", async () => {
  const missing = fake(null, null)
  expect(
    await missing.query.execute({ asOf, id: crypto.randomUUID(), revision: undefined }),
  ).toMatchObject({ constructor: NotFoundError, code: "budget_not_found" })
  const draft = openOf()
  const unconfirmed = fake(draft, null)
  expect(
    await unconfirmed.query.execute({ asOf, id: draft.id, revision: undefined }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_not_confirmed" })
  const confirmed = confirmedOf(draft)
  const amendment = amended(confirmed)
  const chosenDraft = fake(amendment, amendment)
  expect(await chosenDraft.query.execute({ asOf, id: draft.id, revision: 3 })).toMatchObject({
    constructor: ConflictError,
    code: "budget_not_confirmed",
  })
  const unitConfirmed = confirmedOf(
    openOf(draftOf({ scope: { kind: "organization", organization_id: unitId } })),
  )
  const unit = fake(unitConfirmed, unitConfirmed)
  expect(
    await unit.query.execute({ asOf, id: unitConfirmed.id, revision: undefined }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_actuals_unattributed" })
  expect([...missing.reads, ...unconfirmed.reads, ...chosenDraft.reads]).toEqual([])
  expect(unit.reads).toMatchObject([{ organizationId: unitId }])
})

test("親から孫までの所属だけを集計し、循環や親の不在を拒否する", async () => {
  const confirmed = confirmedOf(
    openOf(draftOf({ scope: { kind: "organization", organization_id: unitId } })),
  )
  const scenario = fake(confirmed, confirmed)
  const branch = (organizationUnitId: string, parentOrganizationUnitId: string | null) => ({
    organizationUnitId,
    parentOrganizationUnitId,
  })
  const execute = (units: ReturnType<typeof branch>[]) =>
    scenario.query.execute({
      asOf,
      id: confirmed.id,
      revision: undefined,
      tree: { on: "2027-04-10", revision: 2, units },
    })
  await execute([
    branch("B", "A"),
    branch("A", unitId),
    branch(unitId, null),
    branch("Other", null),
  ])
  expect(scenario.reads).toMatchObject([
    { organizationId: unitId, organizationIds: [unitId, "A", "B"] },
  ])
  expect(await execute([branch(unitId, "A"), branch("A", unitId)])).toMatchObject({
    code: "budget_organization_unavailable",
  })
  expect(await execute([branch("B", null)])).toMatchObject({
    code: "budget_organization_unavailable",
  })
  expect(scenario.reads).toHaveLength(1)
})
