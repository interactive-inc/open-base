import { expect, test } from "vitest"
import {
  readBudgetVariance,
  type BudgetVariancePreparation,
} from "@open-base/core/accounting/budget/application/read-budget-variance"
import {
  BudgetEntity,
  budgetApprovalPayloadOf,
  budgetCommandOf,
  type BudgetSnapshot,
} from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import type { BudgetRevision } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import {
  approvalFor,
  approver,
  draftOf,
  drafter,
  sales,
  supplies,
  unitId,
  unitOf,
} from "@open-base/core/accounting/budget/domain/budget.test-support"

function change(previous: BudgetSnapshot | null, snapshot: BudgetSnapshot["change"], unit = false) {
  const command = previous
    ? {
        ...budgetCommandOf(previous),
        expected_revision: previous.expected_revision + 1,
        change: snapshot,
      }
    : draftOf()
  const payload = previous && budgetApprovalPayloadOf(previous)
  const entity = BudgetEntity.change(previous, command, {
    accountId: snapshot.type === "confirmed" ? approver : drafter,
    approval: payload ? approvalFor(payload) : null,
    organizationUnit: unit ? unitOf() : null,
    others: [],
  })
  if (typeof entity === "string") throw new Error(entity)
  return entity.snapshot
}

function fake(latest: BudgetRevision | null, chosen: BudgetRevision | null) {
  const reads: unknown[] = []
  const finds: Array<number | undefined> = []
  const context = {
    budgets: {
      find: async (_id: string, revision: number | undefined) => {
        finds.push(revision)
        return latest ? { latest, chosen } : null
      },
    },
  }
  const preparation: BudgetVariancePreparation = {
    asOf: "2027-05-10T00:00:00.000Z",
    readActuals: async (input) => {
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
  }
  return { context, preparation, reads, finds }
}

test("最後に確定した版の科目と年度の月で実績を読み、補正の下書きは比べない", async () => {
  const draft = change(null, { type: "drafted" })
  const confirmed = change(draft, { type: "confirmed", application_number: 7 })
  const amendment = change(confirmed, { type: "drafted" })
  const { context, preparation, reads, finds } = fake(
    { revision: 3, snapshot: amendment },
    { revision: 2, snapshot: confirmed },
  )
  const result = await readBudgetVariance(context, confirmed.id, undefined, preparation)
  if (typeof result === "string") throw new Error(result)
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
    await readBudgetVariance(missing.context, crypto.randomUUID(), undefined, missing.preparation),
  ).toBe("budget_unavailable")
  const draft = change(null, { type: "drafted" })
  const unconfirmed = fake({ revision: 1, snapshot: draft }, null)
  expect(
    await readBudgetVariance(unconfirmed.context, draft.id, undefined, unconfirmed.preparation),
  ).toBe("budget_not_confirmed")
  const confirmed = change(draft, { type: "confirmed", application_number: 7 })
  const amendment = change(confirmed, { type: "drafted" })
  const chosenDraft = fake(
    { revision: 3, snapshot: amendment },
    { revision: 3, snapshot: amendment },
  )
  expect(await readBudgetVariance(chosenDraft.context, draft.id, 3, chosenDraft.preparation)).toBe(
    "budget_not_confirmed",
  )
  const unitDraft = BudgetEntity.change(
    null,
    draftOf({ scope: { kind: "organization", organization_id: unitId } }),
    { accountId: drafter, approval: null, organizationUnit: null, others: [] },
  )
  if (typeof unitDraft === "string") throw new Error(unitDraft)
  const unitConfirmed = change(
    unitDraft.snapshot,
    { type: "confirmed", application_number: 7 },
    true,
  )
  const unit = fake(
    { revision: 2, snapshot: unitConfirmed },
    { revision: 2, snapshot: unitConfirmed },
  )
  expect(
    await readBudgetVariance(unit.context, unitConfirmed.id, undefined, unit.preparation),
  ).toBe("budget_actuals_unattributed")
  expect([...missing.reads, ...unconfirmed.reads, ...chosenDraft.reads, ...unit.reads]).toEqual([])
})
