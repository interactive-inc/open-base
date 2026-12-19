import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  expenseCommandSchema,
  type ExpenseCommand,
} from "@open-base/core/accounting/expense/domain/expense-command"
import {
  ExpenseEntity,
  expenseCommandOf,
} from "@open-base/core/accounting/expense/domain/entities/expense.entity"
import type { ExpenseRepository } from "@open-base/core/accounting/expense/infrastructure/repositories/expense.repository"

export type ExpenseStore = Readonly<{
  expenses: Pick<ExpenseRepository, "load" | "findCorrected" | "priorFromPayee" | "save">
}>

/**
 * 下書きと訂正の版の、支払先の登録、税額、控除の割合と、計算に使った登録情報の版を同じバッチで確かめる文。
 */
export type ExpenseDrafting =
  | Readonly<{
      supplier: unknown
      tax: unknown
      deductions: unknown
      tax_period: unknown
      guards: readonly D1PreparedStatement[]
    }>
  | "expense_registration_mismatch"
  | "expense_tax_mismatch"
  | "expense_tax_invalid"

/** 課税期間の初日から支払った日までに、同じ取引先へ立て替えた他の経費の税込の合計を求める。 */
export type ExpensePriorTotal = (counterpartyId: string, from: string) => Promise<number>

export type ExpensePreparation = Readonly<{
  accountId: string
  employeeId: string
  /** 会社の営業日。新しく足した証憑の入力の日にする。 */
  today: string
  /** 承認した経費の取消と払い戻しの記録をする権限を持つか。 */
  settles: boolean
  /** 申請番号の承認を、申請した人と、承認する版の前の版を記録した時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: D1PreparedStatement }>
  /** 業務context同士は依存しないため、合成側が消費税の公開操作で登録、税額、控除の割合を求める。 */
  draft: (expense: ExpenseCommand, prior: ExpensePriorTotal) => Promise<ExpenseDrafting>
  /** 支払先の取引先と、新しく結ぶ証憑のSystemの添付を、版の追記と同じバッチで確かめる文。 */
  references: (expense: ExpenseEntity) => Promise<readonly D1PreparedStatement[]>
  /** 承認と払い戻しの版と同じバッチに並べる、他のcontextへの引き渡し（仕訳の下書き）の文。 */
  effects: (expense: ExpenseEntity, key: string) => Promise<readonly D1PreparedStatement[] | string>
}>

/**
 * 経費の版を一つ足す前の確認。再送なら保存済みの版を、そうでなければ検証した版と、同じバッチで照合する
 * 文と、同じバッチで引き渡す文を返す。
 */
export async function planExpense(
  store: ExpenseStore,
  input: ExpenseCommand,
  key: string,
  prepare: ExpensePreparation,
) {
  const command = expenseCommandSchema.parse(input)
  const { replay, latest, recordedAt } = await store.expenses.load(command.id, key)
  if (replay)
    return JSON.stringify(expenseCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { replay: { id: command.id, revision: replay.revision } }
      : ("idempotency_key_reused" as const)
  if ((latest ? latest.expected_revision + 1 : 0) !== command.expected_revision)
    return "expense_revision_conflict" as const
  const { change } = command
  const drafting = change.type === "drafted" || change.type === "revised"
  const prior: ExpensePriorTotal = (counterpartyId, from) =>
    store.expenses.priorFromPayee(counterpartyId, from, command.spent_on, command.id)
  const drafted = drafting ? await prepare.draft(command, prior) : null
  if (typeof drafted === "string") return drafted
  const approving = change.type === "approved" || change.type === "voided"
  const author = change.type === "approved" ? latest?.prepared_by : prepare.accountId
  const authorization =
    approving && latest && recordedAt && author
      ? await prepare.authorize(change.application_number, author, recordedAt)
      : null
  const corrected =
    change.type === "drafted" && command.corrects
      ? await store.expenses.findCorrected(command.corrects.expense_id)
      : null
  const expense = ExpenseEntity.change(latest, command, {
    accountId: prepare.accountId,
    employeeId: prepare.employeeId,
    today: prepare.today,
    settles: prepare.settles,
    approval: authorization?.approval ?? null,
    drafting: drafted
      ? {
          supplier: drafted.supplier,
          tax: drafted.tax,
          deductions: drafted.deductions,
          tax_period: drafted.tax_period,
        }
      : null,
    corrected,
  })
  if (typeof expense === "string") return expense
  const effects = await prepare.effects(expense, key)
  if (typeof effects === "string") return effects
  const references = [
    ...(authorization ? [authorization.guard] : []),
    ...(drafted?.guards ?? []),
    ...(await prepare.references(expense)),
  ]
  return { expense, references, effects }
}

/** 経費の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。 */
export async function saveExpense(
  store: ExpenseStore,
  input: ExpenseCommand,
  key: string,
  prepare: ExpensePreparation,
) {
  const plan = await planExpense(store, input, key, prepare)
  if (typeof plan === "string") return plan
  if ("replay" in plan) return plan.replay
  return store.expenses.save(plan.expense, key, plan.references, plan.effects)
}
