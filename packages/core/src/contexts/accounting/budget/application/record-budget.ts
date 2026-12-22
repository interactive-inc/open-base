import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ReadJournalAccounts } from "@open-base/core/accounting/journal/interface/queries/read-journal-accounts"
import type { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { BudgetEntity } from "@open-base/core/accounting/budget/domain/entities/budget.entity"

type Deps = Readonly<{
  budgetRepository: BudgetRepository
  approval: VerifyApprovedSubmission
  readJournalAccounts: ReadJournalAccounts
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
  at: Date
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
    const command = omitKeys(props, ["key", "accountId", "procedure", "at", "organizationUnit"])
    const loaded = await this.deps.budgetRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(BudgetEntity.commandOf(replay.snapshot), command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("budget_revision_conflict")
    }

    const scope = props.scope
    const change = props.change

    const requiresUnit = BudgetEntity.requiresOrganizationUnit(latest, command)

    if (requiresUnit && !props.organizationUnit) {
      return new ConflictError("budget_organization_unavailable")
    }

    const authorization =
      change.type === "confirmed" && latest?.status === "draft" && recordedAt
        ? await this.deps.approval.execute({
            number: change.application_number,
            author: latest.drafted_by,
            submittedAt: recordedAt,
            procedure: props.procedure,
            accountId: props.accountId,
            at: props.at,
          })
        : null

    if (authorization instanceof UnavailableError) {
      return new UnavailableError("budget_approval_unavailable", undefined, {
        cause: authorization,
      })
    }

    if (authorization instanceof ApplicationError) {
      return new ConflictError("budget_approval_invalid", undefined, { cause: authorization })
    }

    const others = latest
      ? []
      : await this.deps.budgetRepository.findOverlapping(scope, props.fiscal_year)

    const budget = BudgetEntity.change(latest, command, {
      accountId: props.accountId,
      approval: authorization?.approval ?? null,
      organizationUnit: requiresUnit ? props.organizationUnit : null,
      others,
    })

    if (budget instanceof ApplicationError) {
      return budget
    }

    if (change.type !== "cancelled" && props.lines.length > 0) {
      const accounts = await this.deps.readJournalAccounts.execute({
        accountIds: props.lines.map((line) => line.account_id),
      })

      const active = new Set(
        accounts.flatMap((account) => (account.status === "active" ? [account.id] : [])),
      )

      if (!props.lines.every((line) => active.has(line.account_id))) {
        return new ConflictError("budget_account_unavailable")
      }
    }

    return this.deps.budgetRepository.save(budget, props.key)
  }
}
