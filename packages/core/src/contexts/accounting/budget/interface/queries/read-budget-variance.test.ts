import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import { expect, test } from "vitest"
import { ReadPostedAccountTotals } from "@open-base/core/accounting/journal/interface/queries/read-posted-account-totals"
import { ReadBudgetVariance } from "@open-base/core/accounting/budget/interface/queries/read-budget-variance"
import {
  type BudgetSnapshot,
  BudgetEntity,
} from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import {
  approvalFor,
  approver,
  draftOf,
  drafter,
  sales,
  supplies,
  unitId,
  unitOf,
} from "@open-base/core/accounting/budget/test/budget.test-support"

type BudgetRevision = Readonly<{
  revision: number
  snapshot: BudgetSnapshot
}>

function change(previous: BudgetSnapshot | null, snapshot: BudgetSnapshot["change"], unit = false) {
  const command = previous
    ? {
        ...BudgetEntity.commandOf(previous),
        expected_revision: previous.expected_revision + 1,
        change: snapshot,
      }
    : draftOf()
  const payload = previous && BudgetEntity.approvalPayloadOf(previous)
  const entity = BudgetEntity.change(previous, command, {
    accountId: snapshot.type === "confirmed" ? approver : drafter,
    approval: payload ? approvalFor(payload) : null,
    organizationUnit: unit ? unitOf() : null,
    others: [],
  })
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity.toSnapshot()
}

const asOf = "2027-05-10T00:00:00.000Z"

function fake(latest: BudgetRevision | null, chosen: BudgetRevision | null) {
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
  const draft = change(null, { type: "drafted" })
  const confirmed = change(draft, { type: "confirmed", application_number: 7 })
  const amendment = change(confirmed, { type: "drafted" })
  const { query, reads, finds } = fake(
    { revision: 3, snapshot: amendment },
    { revision: 2, snapshot: confirmed },
  )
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

test("無い予算、確定していない版、組織の単位の予算は実績を読まずに拒否する", async () => {
  const missing = fake(null, null)
  expect(
    await missing.query.execute({ asOf, id: crypto.randomUUID(), revision: undefined }),
  ).toMatchObject({ constructor: NotFoundError, code: "budget_unavailable" })
  const draft = change(null, { type: "drafted" })
  const unconfirmed = fake({ revision: 1, snapshot: draft }, null)
  expect(
    await unconfirmed.query.execute({ asOf, id: draft.id, revision: undefined }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_not_confirmed" })
  const confirmed = change(draft, { type: "confirmed", application_number: 7 })
  const amendment = change(confirmed, { type: "drafted" })
  const chosenDraft = fake(
    { revision: 3, snapshot: amendment },
    { revision: 3, snapshot: amendment },
  )
  expect(await chosenDraft.query.execute({ asOf, id: draft.id, revision: 3 })).toMatchObject({
    constructor: ConflictError,
    code: "budget_not_confirmed",
  })
  const unitDraft = BudgetEntity.change(
    null,
    draftOf({ scope: { kind: "organization", organization_id: unitId } }),
    { accountId: drafter, approval: null, organizationUnit: null, others: [] },
  )
  if (unitDraft instanceof ApplicationError) {
    throw unitDraft
  }
  const unitConfirmed = change(
    unitDraft.toSnapshot(),
    { type: "confirmed", application_number: 7 },
    true,
  )
  const unit = fake(
    { revision: 2, snapshot: unitConfirmed },
    { revision: 2, snapshot: unitConfirmed },
  )
  expect(
    await unit.query.execute({ asOf, id: unitConfirmed.id, revision: undefined }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_actuals_unattributed" })
  expect([...missing.reads, ...unconfirmed.reads, ...chosenDraft.reads, ...unit.reads]).toEqual([])
})
