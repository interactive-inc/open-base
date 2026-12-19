import { expect, test } from "vitest"
import {
  saveExpense,
  type ExpensePreparation,
  type ExpenseStore,
} from "@open-base/core/accounting/expense/application/save-expense"
import {
  ExpenseEntity,
  expenseApprovalPayloadOf,
  expenseCommandOf,
  type ExpenseCorrectedTarget,
  type ExpenseSnapshot,
} from "@open-base/core/accounting/expense/domain/entities/expense.entity"
import type { ExpenseCommand } from "@open-base/core/accounting/expense/domain/expense-command"
import {
  approvalFor,
  claimant,
  draftOf,
  draftSnapshot,
  employee,
  settler,
  taxingOf,
  today,
} from "@open-base/core/accounting/expense/domain/expense.test-support"

const guard = { kind: "approval-guard" } as unknown as D1PreparedStatement
const taxGuard = { kind: "tax-guard" } as unknown as D1PreparedStatement
const reference = { kind: "reference" } as unknown as D1PreparedStatement
const effect = { kind: "journal-draft" } as unknown as D1PreparedStatement
const recordedAt = "2027-04-11T00:00:00Z"

function fake(
  state: {
    replay?: { snapshot: ExpenseSnapshot; revision: number }
    latest?: ExpenseSnapshot
    corrected?: ExpenseCorrectedTarget
    prior?: number
  } = {},
) {
  const saved: {
    expense: ExpenseEntity
    references: readonly D1PreparedStatement[]
    effects: readonly D1PreparedStatement[]
  }[] = []
  const reads: unknown[][] = []
  const store: ExpenseStore = {
    expenses: {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? recordedAt : null,
      }),
      findCorrected: async (id) => {
        reads.push(["corrected", id])
        return state.corrected ?? null
      },
      priorFromPayee: async (...args) => {
        reads.push(["prior", ...args])
        return state.prior ?? 0
      },
      save: async (expense, _key, references, effects) => {
        saved.push({ expense, references, effects: effects ?? [] })
        return { id: expense.snapshot.id, revision: expense.snapshot.expected_revision + 1 }
      },
    },
  }
  return { store, saved, reads }
}

function preparation(overrides: Partial<ExpensePreparation> = {}) {
  const calls: unknown[][] = []
  const prepare: ExpensePreparation = {
    accountId: claimant,
    employeeId: employee,
    today,
    settles: false,
    authorize: async (...args) => {
      calls.push(["authorize", ...args])
      throw new Error("unexpected authorization")
    },
    draft: async (expense, prior) => {
      calls.push(["draft"])
      if (expense.payee.counterparty)
        calls.push(["prior", await prior(expense.payee.counterparty.id, "2027-04-01")])
      return { ...taxingOf(expense), guards: [taxGuard] }
    },
    references: async (expense) => (expense.checksPayee ? [reference] : []),
    effects: async (expense) => (expense.snapshot.status === "approved" ? [effect] : []),
    ...overrides,
  }
  return { prepare, calls }
}

function approving(draft: ExpenseSnapshot): ExpenseCommand {
  return {
    ...expenseCommandOf(draft),
    expected_revision: 1,
    status: "approved",
    change: { type: "approved", application_number: 7 },
    reason: "Approved",
  }
}

test("下書きは税額と控除の割合を消費税の公開操作で求め、照合と証憑の紐付けを同じバッチに並べる", async () => {
  const { store, saved, reads } = fake({ prior: 3000 })
  const { prepare, calls } = preparation()
  const command = draftOf({
    payee: {
      name: "Example Supplier",
      registration_number: "T0000000000000",
      counterparty: { id: crypto.randomUUID(), revision: 1, name: "Example Supplier" },
    },
  })
  expect(await saveExpense(store, command, crypto.randomUUID(), prepare)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(calls).toEqual([["draft"], ["prior", 3000]])
  expect(reads).toEqual([
    ["prior", command.payee.counterparty!.id, "2027-04-01", command.spent_on, command.id],
  ])
  expect(saved[0]?.references).toEqual([taxGuard, reference])
  expect(saved[0]?.effects).toEqual([])
})

test("登録番号が登録情報と合わない、計算できない下書きは保存しない", async () => {
  for (const failure of [
    "expense_registration_mismatch",
    "expense_tax_invalid",
    "expense_tax_mismatch",
  ] as const) {
    const { store, saved } = fake()
    const { prepare } = preparation({ draft: async () => failure })
    expect(await saveExpense(store, draftOf(), crypto.randomUUID(), prepare)).toBe(failure)
    expect(saved).toEqual([])
  }
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、古い版の前提は競合にする", async () => {
  const draft = draftSnapshot()
  const command = expenseCommandOf(draft)
  const replay = fake({ replay: { snapshot: draft, revision: 1 } })
  const { prepare, calls } = preparation()
  expect(await saveExpense(replay.store, command, crypto.randomUUID(), prepare)).toEqual({
    id: draft.id,
    revision: 1,
  })
  expect(
    await saveExpense(replay.store, { ...command, purpose: "Other" }, crypto.randomUUID(), prepare),
  ).toBe("idempotency_key_reused")
  expect(calls).toEqual([])
  const stale = fake({ latest: draft })
  expect(await saveExpense(stale.store, command, crypto.randomUUID(), prepare)).toBe(
    "expense_revision_conflict",
  )
})

test("承認の版は立て替えた本人の申請の承認を確かめ、承認の確認と仕訳の下書きを同じバッチに並べる", async () => {
  const draft = draftSnapshot()
  const approval = approvalFor(expenseApprovalPayloadOf(draft)!)!
  const { store, saved } = fake({ latest: draft })
  const { prepare, calls } = preparation({
    accountId: settler,
    settles: true,
    authorize: async (...args) => {
      calls.push(["authorize", ...args])
      return { approval, guard }
    },
  })
  expect(await saveExpense(store, approving(draft), crypto.randomUUID(), prepare)).toEqual({
    id: draft.id,
    revision: 2,
  })
  expect(calls).toEqual([["authorize", 7, claimant, recordedAt]])
  expect(saved[0]?.references).toEqual([guard])
  expect(saved[0]?.effects).toEqual([effect])
})

test("仕訳の下書きを作れなければ承認の版も保存しない", async () => {
  const draft = draftSnapshot()
  const approval = approvalFor(expenseApprovalPayloadOf(draft)!)!
  const { store, saved } = fake({ latest: draft })
  const { prepare } = preparation({
    authorize: async () => ({ approval, guard }),
    effects: async () => "journal_account_invalid",
  })
  expect(await saveExpense(store, approving(draft), crypto.randomUUID(), prepare)).toBe(
    "journal_account_invalid",
  )
  expect(saved).toEqual([])
})

test("取り消した経費を直す申請は元の経費を読み、取り消していなければ保存しない", async () => {
  const original = crypto.randomUUID()
  const command = draftOf({ corrects: { expense_id: original } })
  const missing = fake()
  expect(
    await saveExpense(missing.store, command, crypto.randomUUID(), preparation().prepare),
  ).toBe("expense_correction_invalid")
  expect(missing.reads).toEqual([["corrected", original]])
  const voided = fake({
    corrected: { status: "voided", claimant_account_id: claimant, attachment_ids: [] },
  })
  expect(
    await saveExpense(voided.store, command, crypto.randomUUID(), preparation().prepare),
  ).toEqual({ id: command.id, revision: 1 })
})
