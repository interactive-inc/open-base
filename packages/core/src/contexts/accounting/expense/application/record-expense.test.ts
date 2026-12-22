import { ConflictError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { ExpenseRepository } from "@open-base/core/accounting/expense/infrastructure/repositories/expense.repository"
import { expect, test } from "vitest"
import { RecordExpense } from "@open-base/core/accounting/expense/application/record-expense"
import { CalculateExpenseTax } from "@open-base/core/accounting/expense/interface/queries/calculate-expense-tax"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import {
  type ExpenseCorrectedTarget,
  type ExpenseSnapshot,
  ExpenseEntity,
} from "@open-base/core/accounting/expense/domain/entities/expense.entity"
import type { ExpenseChangeValue } from "@open-base/core/accounting/expense/domain/values/expense-change.value"
import {
  approvalFor,
  claimant,
  draftOf,
  draftSnapshot,
  employee,
  evidenceOf,
  settler,
  taxingOf,
  today,
} from "@open-base/core/accounting/expense/test/expense.test-support"

/** 承認の照合が返す文。ユースケースは使わない。 */
const unusedGuard = fakeWriteEffect({ kind: "approval-guard" })
const recordedAt = "2027-04-11T00:00:00Z"
const accounts = {
  expense: crypto.randomUUID(),
  payable: crypto.randomUUID(),
  cash: crypto.randomUUID(),
}
const inputs = {
  accountId: claimant,
  employeeId: employee,
  today,
  settles: false,
  procedure: "expense_review@1",
  at: new Date("2027-04-12T00:00:00Z"),
  taxPeriodStart: "04-01",
  journal: { entryId: crypto.randomUUID(), accounts },
}

function fake(
  state: {
    replay?: { snapshot: ExpenseSnapshot; revision: number }
    latest?: ExpenseSnapshot
    corrected?: ExpenseCorrectedTarget
    failure?: ConflictError
  } = {},
) {
  const saved: {
    expense: ExpenseEntity
    entry: Parameters<ExpenseRepository["save"]>[2]
  }[] = []
  const reads: unknown[][] = []
  const store = {
    expenseRepository: repositoryFake(ExpenseRepository, {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? recordedAt : null,
      }),
      findCorrected: async (id) => {
        reads.push(["corrected", id])
        return state.corrected ?? null
      },
      save: async (
        expense: ExpenseEntity,
        _key: string,
        entry: Parameters<ExpenseRepository["save"]>[2],
      ) => {
        if (state.failure) {
          return state.failure
        }
        saved.push({ expense, entry })
        return { id: expense.id, revision: expense.expectedRevision + 1 }
      },
    }),
  }
  return { store, saved, reads }
}

function preparation(
  state: {
    approval?: ReturnType<typeof approvalFor>
    tax?: ConflictError
    inactive?: boolean
    outdated?: boolean
  } = {},
) {
  const calls: unknown[][] = []
  const prepare = {
    approval: repositoryFake(VerifyApprovedSubmission, {
      execute: async (props) => {
        calls.push(["authorize", props.number, props.author, props.submittedAt])
        if (!state.approval) {
          throw new Error("unexpected authorization")
        }
        return { approval: state.approval, guard: unusedGuard }
      },
    }),
    calculateExpenseTax: repositoryFake(CalculateExpenseTax, {
      execute: async (props) => {
        calls.push(["tax", props.taxPeriodStart])
        return (state.tax ?? taxingOf(props.expense)) as Awaited<
          ReturnType<CalculateExpenseTax["execute"]>
        >
      },
    }),
    isPartyActive: repositoryFake(IsPartyActive, {
      execute: async (props) => {
        calls.push(["active", props.id, props.role, props.date])
        return !state.inactive
      },
    }),
    isCustomerVersionCurrent: repositoryFake(IsCustomerVersionCurrent, {
      execute: async (props) => {
        calls.push(["current", props.id])
        return !state.outdated
      },
    }),
  }
  return { prepare, calls }
}

function approving(draft: ExpenseSnapshot): Readonly<ExpenseChangeValue> {
  return {
    ...ExpenseEntity.commandOf(draft),
    expected_revision: 1,
    status: "approved",
    change: { type: "approved", application_number: 7 },
    reason: "Approved",
  }
}

test("下書きは税額と控除の割合を求め、支払先が有効で最新の版かを確かめて保存する", async () => {
  const { store, saved, reads } = fake()
  const { prepare, calls } = preparation()
  const command = draftOf({
    payee: {
      name: "Example Supplier",
      registration_number: "T0000000000000",
      counterparty: { id: crypto.randomUUID(), revision: 1, name: "Example Supplier" },
    },
  })
  expect(
    await new RecordExpense(unitContext, { ...store, ...prepare }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  const supplier = command.payee.counterparty!.id
  expect(calls).toEqual([
    ["tax", "04-01"],
    ["active", supplier, "supplier", command.spent_on],
    ["current", supplier],
  ])
  expect(reads).toEqual([])
  expect(saved[0]?.entry).toBeNull()
})

test("支払先が有効でない、名称か版が古い下書きは保存しない", async () => {
  const command = draftOf({
    payee: {
      name: "Example Supplier",
      registration_number: null,
      counterparty: { id: crypto.randomUUID(), revision: 1, name: "Example Supplier" },
    },
    evidence: [evidenceOf()],
  })
  for (const [state, code] of [
    [{ inactive: true, outdated: true }, "expense_supplier_inactive"],
    [{ outdated: true }, "expense_supplier_outdated"],
  ] as const) {
    const { store, saved } = fake()
    expect(
      await new RecordExpense(unitContext, { ...store, ...preparation(state).prepare }).execute({
        ...command,
        ...inputs,
        key: crypto.randomUUID(),
      }),
    ).toMatchObject({ constructor: ConflictError, code })
    expect(saved).toEqual([])
  }
})

test("登録番号が登録情報と合わない、計算できない下書きは保存しない", async () => {
  for (const failure of [
    "expense_registration_mismatch",
    "expense_tax_invalid",
    "expense_tax_mismatch",
  ] as const) {
    const { store, saved } = fake()
    const { prepare } = preparation({ tax: new ConflictError(failure) })
    expect(
      await new RecordExpense(unitContext, { ...store, ...prepare }).execute({
        ...draftOf(),
        ...inputs,
        key: crypto.randomUUID(),
      }),
    ).toMatchObject({ constructor: ConflictError, code: failure })
    expect(saved).toEqual([])
  }
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、古い版の前提は競合にする", async () => {
  const draft = draftSnapshot()
  const command = ExpenseEntity.commandOf(draft)
  const replay = fake({ replay: { snapshot: draft, revision: 1 } })
  const { prepare, calls } = preparation()
  expect(
    await new RecordExpense(unitContext, { ...replay.store, ...prepare }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 1,
  })
  expect(
    await new RecordExpense(unitContext, { ...replay.store, ...prepare }).execute({
      ...command,
      purpose: "Other",
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(calls).toEqual([])
  const stale = fake({ latest: draft })
  expect(
    await new RecordExpense(unitContext, { ...stale.store, ...prepare }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "expense_revision_conflict" })
})

test("承認の版は立て替えた本人の申請の承認を確かめ、仕訳の下書きを渡して保存する", async () => {
  const draft = draftSnapshot()
  const approval = approvalFor(ExpenseEntity.approvalPayloadOf(draft)!)!
  const { store, saved } = fake({ latest: draft })
  const { prepare, calls } = preparation({ approval })
  expect(
    await new RecordExpense(unitContext, { ...store, ...prepare }).execute({
      ...approving(draft),
      ...inputs,
      accountId: settler,
      settles: true,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 2,
  })
  expect(calls).toEqual([["authorize", 7, claimant, recordedAt]])
  expect(saved[0]?.entry).toMatchObject({ id: inputs.journal.entryId })
})

test("仕訳の下書きを保存できなければ、その理由をそのまま返す", async () => {
  const draft = draftSnapshot()
  const approval = approvalFor(ExpenseEntity.approvalPayloadOf(draft)!)!
  const { store, saved } = fake({
    latest: draft,
    failure: new ConflictError("journal_account_invalid"),
  })
  const { prepare } = preparation({ approval })
  expect(
    await new RecordExpense(unitContext, { ...store, ...prepare }).execute({
      ...approving(draft),
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "journal_account_invalid" })
  expect(saved).toEqual([])
})

test("取り消した経費を直す申請は元の経費を読み、取り消していなければ保存しない", async () => {
  const original = crypto.randomUUID()
  const command = draftOf({ corrects: { expense_id: original } })
  const missing = fake()
  expect(
    await new RecordExpense(unitContext, {
      ...missing.store,
      ...preparation().prepare,
    }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "expense_correction_invalid" })
  expect(missing.reads).toEqual([["corrected", original]])
  const voided = fake({
    corrected: { status: "voided", claimant_account_id: claimant, attachment_ids: [] },
  })
  expect(
    await new RecordExpense(unitContext, {
      ...voided.store,
      ...preparation().prepare,
    }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({ id: command.id, revision: 1 })
})
