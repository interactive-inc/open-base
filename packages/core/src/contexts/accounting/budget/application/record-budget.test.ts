import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import { expect, test } from "vitest"
import { RecordBudget } from "@open-base/core/accounting/budget/application/record-budget"
import type { BudgetEntity } from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import {
  submissionFor,
  approver,
  draftOf,
  drafter,
  nextOf,
  openOf,
  unitId,
  unitOf,
} from "@open-base/core/accounting/budget/test/budget.test-support"

const recordedAt = "2027-03-20T00:00:00.000Z"
const inputs = {
  accountId: approver,
  procedure: "budget_review@1",
  submission: null,
  areAccountsActive: true,
  organizationUnit: null,
}

function fake(state: {
  latest?: BudgetEntity | null
  replay?: BudgetEntity
  others?: BudgetEntity[]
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
        return { id: budget.id, revision: budget.revision }
      },
    }),
  }
  return { context, saved, calls }
}

test("最初の下書きは重なる予算を探し、明細の科目を確かめて保存する", async () => {
  const { context, saved, calls } = fake({})
  const command = draftOf()
  expect(
    await new RecordBudget(unitContext, { ...context }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(calls).toEqual(["overlap"])
  expect(saved[0]?.draftedBy).toBe(approver)
})

test("無いか取り消した科目と、今日ない組織の単位では保存しない", async () => {
  const missing = fake({})
  expect(
    await new RecordBudget(unitContext, {
      ...missing.context,
    }).execute({
      ...draftOf(),
      ...inputs,
      areAccountsActive: false,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_account_unavailable" })
  expect(missing.saved).toEqual([])
  const scope = { kind: "organization" as const, organization_id: unitId }
  const closed = fake({})
  expect(
    await new RecordBudget(unitContext, {
      ...closed.context,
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
  const latest = openOf(draftOf({ scope }))
  const { context, saved, calls } = fake({ latest })
  const command = nextOf(latest, { change: { type: "confirmed", application_number: 7 } })
  expect(
    await new RecordBudget(unitContext, { ...context }).execute({
      ...command,
      ...inputs,
      organizationUnit: unitOf(),
      submission: submissionFor(latest.approvalPayload!),
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(calls).toEqual([])
  expect(saved[0]?.confirmation?.organization_unit).toEqual(unitOf())
  for (const submission of [
    submissionFor(latest.approvalPayload!, { author: approver, decider: drafter }),
    submissionFor(latest.approvalPayload!, { decider: drafter }),
    null,
  ]) {
    expect(
      await new RecordBudget(unitContext, context).execute({
        ...command,
        ...inputs,
        organizationUnit: unitOf(),
        submission,
        key: crypto.randomUUID(),
      }),
    ).toMatchObject({ constructor: ConflictError, code: "budget_approval_invalid" })
  }
  expect(saved).toHaveLength(1)
})

test("取消は科目を確かめず、下書きでない版は承認を求めずに拒否する", async () => {
  const latest = openOf()
  const cancel = fake({ latest })
  const command = nextOf(latest, {})
  expect(
    await new RecordBudget(unitContext, {
      ...cancel.context,
    }).execute({
      ...command,
      change: { type: "cancelled" },
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({ id: latest.id, revision: 2 })
  expect(cancel.calls).toEqual([])
  const cancelled = cancel.saved[0]!
  const after = fake({ latest: cancelled })
  expect(
    await new RecordBudget(unitContext, {
      ...after.context,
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
  const stored = openOf()
  const command = stored.command
  const replay = fake({ replay: stored })
  expect(
    await new RecordBudget(unitContext, {
      ...replay.context,
    }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({ id: stored.id, revision: 1 })
  expect(
    await new RecordBudget(unitContext, {
      ...replay.context,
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
    }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_revision_conflict" })
  expect(replay.saved).toEqual([])
})
