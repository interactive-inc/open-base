import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import { expect, test } from "vitest"
import { ReadJournalAccounts } from "@open-base/core/accounting/journal/interface/queries/read-journal-accounts"
import { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { RecordBudget } from "@open-base/core/accounting/budget/application/record-budget"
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

/** 承認の照合が返す文。ユースケースは使わない。 */
const unusedGuard = fakeWriteEffect({ name: "approval" })
const recordedAt = "2027-03-20T00:00:00.000Z"
const inputs = {
  accountId: approver,
  procedure: "budget_review@1",
  at: new Date("2027-03-22T00:00:00.000Z"),
  organizationUnit: null,
}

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
}) {
  const saved: BudgetEntity[] = []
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
      save: async (budget: BudgetEntity) => {
        saved.push(budget)
        return { id: budget.id, revision: budget.expectedRevision + 1 }
      },
    }),
  }
  const preparation = {
    approval: repositoryFake(VerifyApprovedSubmission, {
      execute: async (props) => {
        calls.push(`authorize:${props.number}:${props.author}:${props.submittedAt}`)
        const payload = state.latest && BudgetEntity.approvalPayloadOf(state.latest)
        if (!payload) {
          throw new Error("no payload")
        }
        return { approval: approvalFor(payload, { number: props.number }), guard: unusedGuard }
      },
    }),
    readJournalAccounts: repositoryFake(ReadJournalAccounts, {
      execute: async (props) => {
        const ids = [...new Set(props.accountIds)]
        calls.push(`accounts:${ids.join(",")}`)
        return ids.map((id) => ({
          id,
          revision: 1,
          code: "400",
          name: "Account",
          normal_side: "credit" as const,
          status: state.unavailable?.includes(id) ? ("voided" as const) : ("active" as const),
        }))
      },
    }),
  }
  return { context, preparation, saved, calls }
}

test("最初の下書きは重なる予算を探し、明細の科目を確かめて保存する", async () => {
  const { context, preparation, saved, calls } = fake({})
  const command = draftOf()
  expect(
    await new RecordBudget(unitContext, { ...context, ...preparation }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(calls).toEqual(["overlap", `accounts:${sales},${supplies}`])
  expect(saved[0]?.draftedBy).toBe(approver)
})

test("無いか取り消した科目と、今日ない組織の単位では保存しない", async () => {
  const missing = fake({ unavailable: [sales] })
  expect(
    await new RecordBudget(unitContext, {
      ...missing.context,
      ...missing.preparation,
    }).execute({
      ...draftOf(),
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_account_unavailable" })
  expect(missing.saved).toEqual([])
  const scope = { kind: "organization" as const, organization_id: unitId }
  const closed = fake({})
  expect(
    await new RecordBudget(unitContext, {
      ...closed.context,
      ...closed.preparation,
    }).execute({
      ...draftOf({ scope }),
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_organization_unavailable" })
  expect([closed.calls, closed.saved]).toEqual([[], []])
})

test("確定は下書きを記録した人と下書きの版の時刻で承認を確かめ、今日の組織の単位の版を固定する", async () => {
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
      ...inputs,
      organizationUnit: unitOf(),
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(calls).toEqual([`authorize:7:${drafter}:${recordedAt}`, `accounts:${sales},${supplies}`])
  expect(saved[0]?.confirmation?.organization_unit).toEqual(unitOf())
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
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({ id: latest.id, revision: 2 })
  expect(cancel.calls).toEqual([])
  const cancelled = cancel.saved[0]!.toSnapshot()
  const after = fake({ latest: cancelled })
  expect(
    await new RecordBudget(unitContext, {
      ...after.context,
      ...after.preparation,
    }).execute({
      ...command,
      expected_revision: 2,
      change: { type: "confirmed", application_number: 7 },
      ...inputs,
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
      ...inputs,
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
      ...inputs,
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
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_revision_conflict" })
  expect(replay.saved).toEqual([])
})
