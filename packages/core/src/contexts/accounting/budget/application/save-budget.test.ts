import { expect, test } from "vitest"
import {
  saveBudget,
  type BudgetPreparation,
} from "@open-base/core/accounting/budget/application/save-budget"
import {
  BudgetEntity,
  budgetApprovalPayloadOf,
  budgetCommandOf,
  type BudgetSnapshot,
} from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import type { BudgetCommand } from "@open-base/core/accounting/budget/domain/budget-command"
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

const accountGuard = { name: "accounts" } as unknown as D1PreparedStatement
const approvalGuard = { name: "approval" } as unknown as D1PreparedStatement
const recordedAt = "2027-03-20T00:00:00.000Z"

function draftSnapshot(command: BudgetCommand = draftOf()) {
  const entity = BudgetEntity.change(null, command, {
    accountId: drafter,
    approval: null,
    organizationUnit: null,
    others: [],
  })
  if (typeof entity === "string") throw new Error(entity)
  return entity.snapshot
}

function fake(state: {
  latest?: BudgetSnapshot | null
  replay?: { snapshot: BudgetSnapshot; revision: number }
  others?: BudgetSnapshot[]
  unavailable?: string[]
  unit?: boolean
}) {
  const saved: Array<{ budget: BudgetEntity; references: readonly D1PreparedStatement[] }> = []
  const calls: string[] = []
  const context = {
    budgets: {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? recordedAt : null,
      }),
      findOverlapping: async () => {
        calls.push("overlap")
        return state.others ?? []
      },
      save: async (
        budget: BudgetEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ budget, references })
        return { id: budget.snapshot.id, revision: budget.snapshot.expected_revision + 1 }
      },
    },
  }
  const preparation: BudgetPreparation = {
    accountId: approver,
    authorize: async (number, author, submittedAt) => {
      calls.push(`authorize:${number}:${author}:${submittedAt}`)
      const payload = state.latest && budgetApprovalPayloadOf(state.latest)
      if (!payload) throw new Error("no payload")
      return { approval: approvalFor(payload, { number }), guard: approvalGuard }
    },
    accounts: async (ids) => {
      calls.push(`accounts:${ids.join(",")}`)
      return { unavailable: state.unavailable ?? [], guard: accountGuard }
    },
    organizationUnit: async (id) => {
      calls.push(`unit:${id}`)
      return state.unit === false ? null : unitOf(id)
    },
  }
  return { context, preparation, saved, calls }
}

test("最初の下書きは重なる予算を探し、明細の科目の検査を保存と同じバッチに並べる", async () => {
  const { context, preparation, saved, calls } = fake({})
  const command = draftOf()
  expect(await saveBudget(context, command, crypto.randomUUID(), preparation)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(calls).toEqual(["overlap", `accounts:${sales},${supplies}`])
  expect(saved[0]?.references).toEqual([accountGuard])
  expect(saved[0]?.budget.snapshot.drafted_by).toBe(approver)
})

test("無いか取り消した科目と、今日ない組織の単位では保存しない", async () => {
  const missing = fake({ unavailable: [sales] })
  expect(
    await saveBudget(missing.context, draftOf(), crypto.randomUUID(), missing.preparation),
  ).toBe("budget_account_unavailable")
  expect(missing.saved).toEqual([])
  const scope = { kind: "organization" as const, organization_id: unitId }
  const closed = fake({ unit: false })
  expect(
    await saveBudget(closed.context, draftOf({ scope }), crypto.randomUUID(), closed.preparation),
  ).toBe("budget_organization_unavailable")
  expect(closed.calls).toEqual([`unit:${unitId}`])
})

test("確定は下書きを記録した人と下書きの版の時刻で承認を確かめ、承認の検査を同じバッチに並べる", async () => {
  const scope = { kind: "organization" as const, organization_id: unitId }
  const latest = draftSnapshot(draftOf({ scope }))
  const { context, preparation, saved, calls } = fake({ latest })
  const command = {
    ...budgetCommandOf(latest),
    expected_revision: 1,
    change: { type: "confirmed" as const, application_number: 7 },
  }
  expect(await saveBudget(context, command, crypto.randomUUID(), preparation)).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(calls).toEqual([
    `unit:${unitId}`,
    `authorize:7:${drafter}:${recordedAt}`,
    `accounts:${sales},${supplies}`,
  ])
  expect(saved[0]?.references).toEqual([approvalGuard, accountGuard])
  expect(saved[0]?.budget.snapshot.confirmation?.organization_unit).toEqual(unitOf())
})

test("取消は科目を確かめず、下書きでない版は承認を求めずに拒否する", async () => {
  const latest = draftSnapshot()
  const cancel = fake({ latest })
  const command = { ...budgetCommandOf(latest), expected_revision: 1 }
  expect(
    await saveBudget(
      cancel.context,
      { ...command, change: { type: "cancelled" } },
      crypto.randomUUID(),
      cancel.preparation,
    ),
  ).toEqual({ id: latest.id, revision: 2 })
  expect(cancel.calls).toEqual([])
  expect(cancel.saved[0]?.references).toEqual([])
  const cancelled = cancel.saved[0]!.budget.snapshot
  const after = fake({ latest: cancelled })
  expect(
    await saveBudget(
      after.context,
      { ...command, expected_revision: 2, change: { type: "confirmed", application_number: 7 } },
      crypto.randomUUID(),
      after.preparation,
    ),
  ).toBe("budget_cancelled")
  expect(after.calls).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、古い版は競合にする", async () => {
  const stored = draftSnapshot()
  const command = budgetCommandOf(stored)
  const replay = fake({ replay: { snapshot: stored, revision: 1 } })
  expect(
    await saveBudget(replay.context, command, crypto.randomUUID(), replay.preparation),
  ).toEqual({ id: stored.id, revision: 1 })
  expect(
    await saveBudget(
      replay.context,
      { ...command, title: "Other" },
      crypto.randomUUID(),
      replay.preparation,
    ),
  ).toBe("idempotency_key_reused")
  const stale = fake({ latest: stored })
  expect(await saveBudget(stale.context, command, crypto.randomUUID(), stale.preparation)).toBe(
    "budget_revision_conflict",
  )
  expect(replay.saved).toEqual([])
})
