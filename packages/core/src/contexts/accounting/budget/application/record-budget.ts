import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  type BudgetOrganizationUnit,
  BudgetEntity,
} from "@open-base/core/accounting/budget/domain/entities/budget.entity"

type Deps = Readonly<{
  budgetRepository: BudgetRepository
}> &
  BudgetReferences<WriteEffect>

/** 予算が指す勘定科目を確かめた結果。 */
export type BudgetAccountCheck<Effect extends object> = Readonly<{
  /** 無いか取り消した科目。 */
  unavailable: readonly string[]
  /** 読んだ科目の版が、予算の版の追記まで変わらないことを確かめる文。 */
  guard: Effect
}>

/** 合成側がSystemの承認、仕訳と帳簿の勘定科目、Companyの組織の公開操作から用意する。 */
export type BudgetReferences<Effect extends object> = Readonly<{
  accountId: string
  /** 申請番号の承認を、下書きを記録した人と下書きの版を記録した時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: Effect }>
  /** 勘定科目を仕訳と帳簿の公開操作で読む。業務context同士は依存しないため、合成側が読む。 */
  accounts: (accountIds: readonly string[]) => Promise<BudgetAccountCheck<Effect>>
  /** 組織の単位の今日の版。今日なければ null。 */
  organizationUnit: (organizationUnitId: string) => Promise<BudgetOrganizationUnit | null>
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  title: string
  fiscal_year: { starts_month: string; ends_month: string }
  scope: { kind: "company" } | { kind: "organization"; organization_id: string }
  lines: { account_id: string; month: string; amount_yen: number }[]
  change:
    | { type: "drafted" }
    | { type: "confirmed"; application_number: number }
    | { type: "cancelled" }
  reason?: string | undefined
  key: string
}>

/**
 * 予算の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。確定は、直前の下書きの版に
 * 結び付いた本人以外の承認を合成側で確かめ、同じバッチで照合する。下書きと確定の版は、明細の科目が取り消していない
 * 勘定科目であることを同じバッチで確かめる。組織の単位は最初の版で今日あることを確かめ、確定の版にその日の版を固定する。
 */
export class RecordBudget {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.budgetRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt
    if (replay)
      return sameJson(BudgetEntity.commandOf(replay.snapshot), omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision)
      return new ConflictError("budget_revision_conflict")
    const scope = props.scope
    const change = props.change
    const unit =
      BudgetEntity.requiresOrganizationUnit(latest, props) && scope.kind === "organization"
        ? await this.deps.organizationUnit(scope.organization_id)
        : null
    if (BudgetEntity.requiresOrganizationUnit(latest, props) && !unit)
      return new ConflictError("budget_organization_unavailable")
    const authorization =
      change.type === "confirmed" && latest?.status === "draft" && recordedAt
        ? await this.deps.authorize(change.application_number, latest.drafted_by, recordedAt)
        : null
    const others = latest
      ? []
      : await this.deps.budgetRepository.findOverlapping(scope, props.fiscal_year)
    const budget = BudgetEntity.change(latest, omitKeys(props, ["key"]), {
      accountId: this.deps.accountId,
      approval: authorization?.approval ?? null,
      organizationUnit: unit,
      others,
    })
    if (budget instanceof ApplicationError) return budget
    const references = authorization ? [authorization.guard] : []
    if (change.type !== "cancelled" && props.lines.length > 0) {
      const accounts = await this.deps.accounts([
        ...new Set(props.lines.map((line) => line.account_id)),
      ])
      if (accounts.unavailable.length > 0) return new ConflictError("budget_account_unavailable")
      references.push(accounts.guard)
    }
    return this.deps.budgetRepository.save(budget, props.key, references)
  }
}
