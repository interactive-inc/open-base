import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ExpenseRepository } from "@open-base/core/accounting/expense/infrastructure/repositories/expense.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { ExpenseEntity } from "@open-base/core/accounting/expense/domain/entities/expense.entity"

/**
 * 下書きと訂正の版の、支払先の登録、税額、控除の割合と、計算に使った登録情報の版を同じバッチで確かめる文。
 */
export type ExpenseDrafting<Effect extends object> =
  | Readonly<{
      supplier: unknown
      tax: unknown
      deductions: unknown
      tax_period: unknown
      guards: readonly Effect[]
    }>
  | ConflictError

/** 課税期間の初日から支払った日までに、同じ取引先へ立て替えた他の経費の税込の合計を求める。 */
export type ExpensePriorTotal = (counterpartyId: string, from: string) => Promise<number>

export type ExpenseReferences<Effect extends object> = Readonly<{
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
  ) => Promise<{ approval: ApprovedSubmission; guard: Effect }>
  /** 業務context同士は依存しないため、合成側が消費税の公開操作で登録、税額、控除の割合を求める。 */
  draft: (expense: Omit<Props, "key">, prior: ExpensePriorTotal) => Promise<ExpenseDrafting<Effect>>
  /** 支払先の取引先と、新しく結ぶ証憑のSystemの添付を、版の追記と同じバッチで確かめる文。 */
  references: (expense: ExpenseEntity) => Promise<readonly Effect[]>
  /** 承認と払い戻しの版と同じバッチに並べる、他のcontextへの引き渡し（仕訳の下書き）の文。 */
  effects: (expense: ExpenseEntity, key: string) => Promise<readonly Effect[] | ApplicationError>
}>

type Deps = Readonly<{
  expenseRepository: ExpenseRepository
}> &
  ExpenseReferences<WriteEffect>

type Props = Readonly<{
  id: string
  expected_revision: number
  spent_on: string
  payee: {
    name: string
    registration_number: string | null
    counterparty: { id: string; revision: number; name: string } | null
  }
  purpose: string
  account_code: string | null
  lines: {
    category: string
    amount_minor: number
    stated_tax_minor: number | null
    transitional: Record<string, string> | null
  }[]
  evidence: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
    form: "electronic" | "scan"
    received_on: string
  }[]
  corrects: { expense_id: string } | null
  note: string | null
  status: "draft" | "voided" | "discarded" | "approved" | "reimbursed"
  change:
    | { type: "drafted" }
    | { type: "revised" }
    | { type: "approved"; application_number: number }
    | {
        type: "reimbursed"
        reimbursed_on: string
        method: "bank_transfer" | "cash" | "other"
        reference: string | null
      }
    | { type: "voided"; application_number: number }
    | { type: "discarded" }
  reason: string
  key: string
}>

/** 経費の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。 */
export class RecordExpense {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const plan = await this.planExpense(omitKeys(props, ["key"]), props.key)

    if (plan instanceof ApplicationError) {
      return plan
    }

    if ("replay" in plan) {
      return plan.replay
    }

    return this.deps.expenseRepository.save(plan.expense, props.key, plan.references, plan.effects)
  }
  /**
   * 経費の版を一つ足す前の確認。再送なら保存済みの版を、そうでなければ検証した版と、同じバッチで照合する
   * 文と、同じバッチで引き渡す文を返す。
   */
  private async planExpense(input: Omit<Props, "key">, key: string) {
    const command = input
    const loaded = await this.deps.expenseRepository.load(command.id, key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(ExpenseEntity.commandOf(replay.snapshot), command)
        ? { replay: { id: command.id, revision: replay.revision } }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest ? latest.expected_revision + 1 : 0) !== command.expected_revision) {
      return new ConflictError("expense_revision_conflict")
    }

    const change = command.change
    const drafting = change.type === "drafted" || change.type === "revised"

    const prior: ExpensePriorTotal = (counterpartyId, from) =>
      this.deps.expenseRepository.priorFromPayee(counterpartyId, from, command.spent_on, command.id)

    const drafted = drafting ? await this.deps.draft(command, prior) : null

    if (drafted instanceof ApplicationError) {
      return drafted
    }

    const approving = change.type === "approved" || change.type === "voided"
    const author = change.type === "approved" ? latest?.prepared_by : this.deps.accountId

    const authorization =
      approving && latest && recordedAt && author
        ? await this.deps.authorize(change.application_number, author, recordedAt)
        : null

    const corrected =
      change.type === "drafted" && command.corrects
        ? await this.deps.expenseRepository.findCorrected(command.corrects.expense_id)
        : null

    const expense = ExpenseEntity.change(latest, command, {
      accountId: this.deps.accountId,
      employeeId: this.deps.employeeId,
      today: this.deps.today,
      settles: this.deps.settles,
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

    if (expense instanceof ApplicationError) {
      return expense
    }

    const effects = await this.deps.effects(expense, key)

    if (effects instanceof ApplicationError) {
      return effects
    }

    const references = [
      ...(authorization ? [authorization.guard] : []),
      ...(drafted?.guards ?? []),
      ...(await this.deps.references(expense)),
    ]

    return { expense, references, effects }
  }
}
