import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  budgetCommandSchema,
  type BudgetCommand,
} from "@open-base/core/accounting/budget/domain/budget-command"
import {
  BudgetEntity,
  budgetCommandOf,
  requiresBudgetOrganizationUnit,
  type BudgetOrganizationUnit,
} from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import type { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"

type Context = Readonly<{ budgets: Pick<BudgetRepository, "load" | "findOverlapping" | "save"> }>

/** 予算が指す勘定科目を確かめた結果。 */
export type BudgetAccountCheck = Readonly<{
  /** 無いか取り消した科目。 */
  unavailable: readonly string[]
  /** 読んだ科目の版が、予算の版の追記まで変わらないことを確かめる文。 */
  guard: D1PreparedStatement
}>

/** 合成側がSystemの承認、仕訳と帳簿の勘定科目、Companyの組織の公開操作から用意する。 */
export type BudgetPreparation = Readonly<{
  accountId: string
  /** 申請番号の承認を、下書きを記録した人と下書きの版を記録した時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: D1PreparedStatement }>
  /** 勘定科目を仕訳と帳簿の公開操作で読む。業務context同士は依存しないため、合成側が読む。 */
  accounts: (accountIds: readonly string[]) => Promise<BudgetAccountCheck>
  /** 組織の単位の今日の版。今日なければ null。 */
  organizationUnit: (organizationUnitId: string) => Promise<BudgetOrganizationUnit | null>
}>

/**
 * 予算の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。確定は、直前の下書きの版に
 * 結び付いた本人以外の承認を合成側で確かめ、同じバッチで照合する。下書きと確定の版は、明細の科目が取り消していない
 * 勘定科目であることを同じバッチで確かめる。組織の単位は最初の版で今日あることを確かめ、確定の版にその日の版を固定する。
 */
export async function saveBudget(
  c: Context,
  input: BudgetCommand,
  key: string,
  preparation: BudgetPreparation,
) {
  const command = budgetCommandSchema.parse(input)
  const { replay, latest, recordedAt } = await c.budgets.load(command.id, key)
  if (replay)
    return JSON.stringify(budgetCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((latest ? latest.expected_revision + 1 : 0) !== command.expected_revision)
    return "budget_revision_conflict"
  const { scope, change } = command
  const unit =
    requiresBudgetOrganizationUnit(latest, command) && scope.kind === "organization"
      ? await preparation.organizationUnit(scope.organization_id)
      : null
  if (requiresBudgetOrganizationUnit(latest, command) && !unit)
    return "budget_organization_unavailable"
  const authorization =
    change.type === "confirmed" && latest?.status === "draft" && recordedAt
      ? await preparation.authorize(change.application_number, latest.drafted_by, recordedAt)
      : null
  const others = latest ? [] : await c.budgets.findOverlapping(scope, command.fiscal_year)
  const budget = BudgetEntity.change(latest, command, {
    accountId: preparation.accountId,
    approval: authorization?.approval ?? null,
    organizationUnit: unit,
    others,
  })
  if (typeof budget === "string") return budget
  const references = authorization ? [authorization.guard] : []
  if (change.type !== "cancelled" && command.lines.length > 0) {
    const accounts = await preparation.accounts([
      ...new Set(command.lines.map((line) => line.account_id)),
    ])
    if (accounts.unavailable.length > 0) return "budget_account_unavailable"
    references.push(accounts.guard)
  }
  return c.budgets.save(budget, key, references)
}
