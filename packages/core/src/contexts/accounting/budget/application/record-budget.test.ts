import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import { expect, test } from "vitest"
import {
  RecordBudget,
  type BudgetReferences,
} from "@open-base/core/accounting/budget/application/record-budget"
import {
  type BudgetSnapshot,
  BudgetEntity,
} from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import type { BudgetChangeValue } from "@open-base/core/accounting/budget/domain/values/budget-change.value"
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

const accountGuard = fakeWriteEffect({ name: "accounts" })
const approvalGuard = fakeWriteEffect({ name: "approval" })
const recordedAt = "2027-03-20T00:00:00.000Z"

function draftSnapshot(command: Readonly<BudgetChangeValue> = draftOf()) {
  const entity = BudgetEntity.change(null, command, {
    accountId: drafter,
    approval: null,
    organizationUnit: null,
    others: [],
  })
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity.toSnapshot()
}

function fake(state: {
  latest?: BudgetSnapshot | null
  replay?: { snapshot: BudgetSnapshot; revision: number }
  others?: BudgetSnapshot[]
  unavailable?: string[]
  unit?: boolean
}) {
  const saved: Array<{ budget: BudgetEntity; references: readonly object[] }> = []
  const calls: string[] = []
  const context = {
    budgetRepository: repositoryFake(BudgetRepository, {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? recordedAt : null,
      }),
      findOverlapping: async () => {
        calls.push("overlap")
        return state.others ?? []
      },
      save: async (budget: BudgetEntity, _key: string, references: readonly object[]) => {
        saved.push({ budget, references })
        return { id: budget.id, revision: budget.expectedRevision + 1 }
      },
    }),
  }
  const preparation: BudgetReferences<WriteEffect> = {
    accountId: approver,
    authorize: async (number, author, submittedAt) => {
      calls.push(`authorize:${number}:${author}:${submittedAt}`)
      const payload = state.latest && BudgetEntity.approvalPayloadOf(state.latest)
      if (!payload) {
        throw new Error("no payload")
      }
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
  expect(
    await new RecordBudget(unitContext, { ...context, ...preparation }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(calls).toEqual(["overlap", `accounts:${sales},${supplies}`])
  expect(saved[0]?.references).toEqual([accountGuard])
  expect(saved[0]?.budget.draftedBy).toBe(approver)
})

test("無いか取り消した科目と、今日ない組織の単位では保存しない", async () => {
  const missing = fake({ unavailable: [sales] })
  expect(
    await new RecordBudget(unitContext, {
      ...missing.context,
      ...missing.preparation,
    }).execute({
      ...draftOf(),
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_account_unavailable" })
  expect(missing.saved).toEqual([])
  const scope = { kind: "organization" as const, organization_id: unitId }
  const closed = fake({ unit: false })
  expect(
    await new RecordBudget(unitContext, {
      ...closed.context,
      ...closed.preparation,
    }).execute({
      ...draftOf({ scope }),
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_organization_unavailable" })
  expect(closed.calls).toEqual([`unit:${unitId}`])
})

test("確定は下書きを記録した人と下書きの版の時刻で承認を確かめ、承認の検査を同じバッチに並べる", async () => {
  const scope = { kind: "organization" as const, organization_id: unitId }
  const latest = draftSnapshot(draftOf({ scope }))
  const { context, preparation, saved, calls } = fake({ latest })
  const command = {
    ...BudgetEntity.commandOf(latest),
    expected_revision: 1,
    change: { type: "confirmed" as const, application_number: 7 },
  }
  expect(
    await new RecordBudget(unitContext, { ...context, ...preparation }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(calls).toEqual([
    `unit:${unitId}`,
    `authorize:7:${drafter}:${recordedAt}`,
    `accounts:${sales},${supplies}`,
  ])
  expect(saved[0]?.references).toEqual([approvalGuard, accountGuard])
  expect(saved[0]?.budget.confirmation?.organization_unit).toEqual(unitOf())
})

test("取消は科目を確かめず、下書きでない版は承認を求めずに拒否する", async () => {
  const latest = draftSnapshot()
  const cancel = fake({ latest })
  const command = { ...BudgetEntity.commandOf(latest), expected_revision: 1 }
  expect(
    await new RecordBudget(unitContext, {
      ...cancel.context,
      ...cancel.preparation,
    }).execute({
      ...command,
      change: { type: "cancelled" },
      key: crypto.randomUUID(),
    }),
  ).toEqual({ id: latest.id, revision: 2 })
  expect(cancel.calls).toEqual([])
  expect(cancel.saved[0]?.references).toEqual([])
  const cancelled = cancel.saved[0]!.budget.toSnapshot()
  const after = fake({ latest: cancelled })
  expect(
    await new RecordBudget(unitContext, {
      ...after.context,
      ...after.preparation,
    }).execute({
      ...command,
      expected_revision: 2,
      change: { type: "confirmed", application_number: 7 },
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_cancelled" })
  expect(after.calls).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、古い版は競合にする", async () => {
  const stored = draftSnapshot()
  const command = BudgetEntity.commandOf(stored)
  const replay = fake({ replay: { snapshot: stored, revision: 1 } })
  expect(
    await new RecordBudget(unitContext, {
      ...replay.context,
      ...replay.preparation,
    }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toEqual({ id: stored.id, revision: 1 })
  expect(
    await new RecordBudget(unitContext, {
      ...replay.context,
      ...replay.preparation,
    }).execute({
      ...command,
      title: "Other",
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  const stale = fake({ latest: stored })
  expect(
    await new RecordBudget(unitContext, {
      ...stale.context,
      ...stale.preparation,
    }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_revision_conflict" })
  expect(replay.saved).toEqual([])
})
