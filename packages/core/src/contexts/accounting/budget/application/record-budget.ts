import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/system/workflow/domain/values/submission-evidence.value"
import { BudgetEntity } from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import { BudgetChangeValue } from "@open-base/core/accounting/budget/domain/values/budget-change.value"

type Deps = Readonly<{
  budgetRepository: BudgetRepository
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
  accountId: string
  procedure: string | undefined
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない変更なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
  /** 明細の科目が全部、明細の月に有効な勘定科目か。 */
  areAccountsActive: boolean
  accountGuard?: Parameters<BudgetRepository["save"]>[2]
  /** 組織の単位の今日の版。会社全体の予算か、今日その単位が無ければ null。 */
  organizationUnit: {
    id: string
    period_id: string
    period_revision: number
    code: string
    name: string
    organization_revision: number
    as_of: string
  } | null
}>

/**
 * 予算の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。確定は、直前の下書きの版に
 * 結び付いた本人以外の承認を確かめる。下書きと確定の版は、明細の科目が取り消していない
 * 勘定科目であることを確かめる。組織の単位は最初の版で今日あることを確かめ、確定の版にその日の版を固定する。
 */
export class RecordBudget {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new BudgetChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      title: props.title,
      fiscal_year: props.fiscal_year,
      scope: props.scope,
      lines: props.lines,
      change: props.change,
      reason: props.reason,
    })

    const loaded = await this.deps.budgetRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("budget_revision_conflict")
    }

    if (command.requiresOrganizationUnit && !props.organizationUnit) {
      return new ConflictError("budget_organization_unavailable")
    }

    const approval =
      props.change.type === "confirmed" && loaded.latest?.status === "draft" && loaded.recordedAt
        ? ApprovedSubmission.verify({
            submission: props.submission,
            author: loaded.latest.draftedBy,
            submittedAt: loaded.recordedAt,
            procedure: props.procedure,
          })
        : null

    if (approval instanceof UnavailableError) {
      return new UnavailableError("budget_approval_unavailable", undefined, {
        cause: approval,
      })
    }

    if (approval instanceof ApplicationError) {
      return new ConflictError("budget_approval_invalid", undefined, { cause: approval })
    }

    const budget = loaded.latest
      ? loaded.latest.change(command, {
          accountId: props.accountId,
          approval,
          organizationUnit: props.organizationUnit,
        })
      : BudgetEntity.open(command, {
          accountId: props.accountId,
          others: await this.deps.budgetRepository.findOverlapping(command),
        })

    if (budget instanceof ApplicationError) {
      return budget
    }

    if (props.change.type !== "cancelled" && !props.areAccountsActive) {
      return new ConflictError("budget_account_unavailable")
    }

    return this.deps.budgetRepository.save(budget, props.key, props.accountGuard)
  }
}
