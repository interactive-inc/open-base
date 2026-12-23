import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import { budgetLineRules } from "@open-base/core/accounting/budget/lib/budget-line-rules"
import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { BudgetChangeValue } from "@open-base/core/accounting/budget/domain/values/budget-change.value"
import { budgetApprovalRules } from "@open-base/core/accounting/budget/lib/budget-approval-rules"

/** 確定の版に固定する組織の単位の版。入口がCompanyの公開操作で確定する日の状態を読む。 */
const budgetOrganizationUnitSchema = z.strictObject({
  id: z.uuid().lowercase(),
  period_id: z.string().min(1).max(200),
  period_revision: z.number().int().positive(),
  code: z.string().max(200),
  name: z.string().max(500),
  /** 組織の変更の版。読んだ時点のCompanyの組織の状態を指す。 */
  organization_revision: z.number().int().nonnegative(),
  as_of: z.iso.date(),
})
export type BudgetOrganizationUnit = z.infer<typeof budgetOrganizationUnitSchema>

/** 最後に確定した版。補正の下書きを足しても、承認を受けて確定するまでこの版が有効な予算になる。 */
const confirmationSchema = z.strictObject({
  revision: z.number().int().positive(),
  application_number: BudgetChangeValue.applicationNumberSchema,
  organization_unit: budgetOrganizationUnitSchema.nullable(),
})

const derivedSchema = z.strictObject({
  status: z.enum(["draft", "confirmed", "cancelled"]),
  /** 最後の下書きの版を記録した人のアカウント。確定の承認は、この人以外の判断を求める。 */
  drafted_by: z.uuid(),
  total_yen: budgetLineRules.yenSchema,
  confirmation: confirmationSchema.nullable(),
})
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

const STATUS_OF = { drafted: "draft", confirmed: "confirmed", cancelled: "cancelled" } as const

export const budgetSnapshotSchema = BudgetChangeValue.fieldsSchema
  .extend(derivedSchema.shape)
  .refine(BudgetChangeValue.isWellFormed, "invalid budget")
  .refine(
    (value) =>
      value.status === STATUS_OF[value.change.type] &&
      (value.change.type !== "confirmed" ||
        (value.confirmation?.revision === value.expected_revision + 1 &&
          value.confirmation.application_number === value.change.application_number)) &&
      (value.confirmation === null ||
        (value.confirmation.organization_unit !== null) === (value.scope.kind === "organization")),
    "inconsistent budget",
  )
export type BudgetSnapshot = z.infer<typeof budgetSnapshotSchema>

const contentOf = (value: BudgetChangeValue | BudgetSnapshot) => [
  value.title,
  value.fiscal_year,
  value.scope,
  value.lines,
]
const sameScope = (left: BudgetChangeValue["scope"], right: BudgetChangeValue["scope"]) =>
  sameJson(left, right)
const overlaps = (
  left: BudgetChangeValue["fiscal_year"],
  right: BudgetChangeValue["fiscal_year"],
) => left.starts_month <= right.ends_month && right.starts_month <= left.ends_month

export type BudgetContext = Readonly<{
  accountId: string
  /** 確定の版で、直前の下書きの版を本文にした承認。 */
  approval: ApprovedSubmission | null
  /** 組織の単位の今日の版。`BudgetEntity.requiresOrganizationUnit` が真の版で使う。 */
  organizationUnit: BudgetOrganizationUnit | null
  /** 同じ組織の単位で年度が重なる、取り消していない他の予算の最新の版。 */
  others: readonly BudgetSnapshot[]
}>

type Props = Readonly<{
  id: string
  expectedRevision: number
  title: string
  fiscalYear: { starts_month: string; ends_month: string }
  scope: { kind: "company" } | { kind: "organization"; organization_id: string }
  lines: { account_id: string; month: string; amount_yen: number }[]
  change:
    | { type: "drafted" }
    | { type: "confirmed"; application_number: number }
    | { type: "cancelled" }
  status: "confirmed" | "cancelled" | "draft"
  draftedBy: string
  totalYen: number
  confirmation: {
    revision: number
    application_number: number
    organization_unit: {
      id: string
      period_id: string
      period_revision: number
      code: string
      name: string
      organization_revision: number
      as_of: string
    } | null
  } | null
  reason: string | undefined
}>

/**
 * 予算の版。下書きは何度でも直せ、確定は直前の下書きの版を本文にした承認を、その下書きを記録した人以外が
 * 判断したときだけ足せる。確定の版は下書きの内容を変えない。補正は確定した予算に下書きを足し、承認を受けて
 * 確定するまで前の確定の版が有効なまま残る。取消は一度も確定していない下書きだけで、取り消した予算には版を
 * 足さない。年度と組織の単位は最初の版から変えず、同じ組織の単位で年度が重なる予算は一つだけ。
 */
export class BudgetEntity {
  readonly id
  readonly expectedRevision
  readonly title
  readonly fiscalYear
  readonly scope
  readonly lines
  readonly change
  readonly status
  readonly draftedBy
  readonly totalYen
  readonly confirmation
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.title = props.title
    this.fiscalYear = props.fiscalYear
    this.scope = props.scope
    this.lines = props.lines
    this.change = props.change
    this.status = props.status
    this.draftedBy = props.draftedBy
    this.totalYen = props.totalYen
    this.confirmation = props.confirmation
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 現在の状態から履歴に残す業務項目だけを取り出す。 */
  toSnapshot() {
    return {
      id: this.id,
      expected_revision: this.expectedRevision,
      title: this.title,
      fiscal_year: this.fiscalYear,
      scope: this.scope,
      lines: this.lines,
      change: this.change,
      status: this.status,
      drafted_by: this.draftedBy,
      total_yen: this.totalYen,
      confirmation: this.confirmation,
      ...(this.reason === undefined ? {} : { reason: this.reason }),
    }
  }

  /** 保存した版から利用者が送った版を取り出す。再送の比較に使う。 */
  static commandOf(snapshot: BudgetSnapshot): Readonly<BudgetChangeValue> {
    const entries = Object.entries(snapshot).filter((entry) => !DERIVED_KEYS.includes(entry[0]))

    return BudgetChangeValue.schema.parse(Object.fromEntries(entries))
  }

  /** 下書きの版を承認に回す本文。下書きでなければ無い。 */
  static approvalPayloadOf(snapshot: BudgetSnapshot) {
    if (snapshot.status !== "draft") {
      return null
    }

    const year = snapshot.fiscal_year

    return budgetApprovalRules.payload(snapshot, {
      title: snapshot.title,
      fiscal_year: `${year.starts_month}..${year.ends_month}`,
      scope:
        snapshot.scope.kind === "company"
          ? "company"
          : `organization:${snapshot.scope.organization_id}`,
      lines: snapshot.lines.length,
      total_yen: snapshot.total_yen,
    })
  }

  /**
   * 版に理由が要るか。確定の版と、確定した予算に足す補正の下書きは、承認を受けた予算を変える版なので理由を省けない。
   * 一度も確定していない予算の下書きと取消は、危険度の低い下書きとして理由を省ける。
   */
  private static requiresReason(previous: BudgetSnapshot | null, command: BudgetChangeValue) {
    return command.change.type === "confirmed" || (previous?.confirmation ?? null) !== null
  }

  /**
   * 消せる予算か。一度も確定していない予算（下書きと取り消した下書き）だけを消せる。確定した予算は、補正の下書きが
   * 最新の版でも、確定の版を残すために消さない。
   */
  static isDeletable(latest: BudgetSnapshot) {
    return latest.confirmation === null && latest.status !== "confirmed"
  }

  /** 組織の単位を Company で確かめる版か。最初の版で今日あることを、確定の版で確定する日の版を確かめる。 */
  static requiresOrganizationUnit(previous: BudgetSnapshot | null, command: BudgetChangeValue) {
    return (
      command.scope.kind === "organization" &&
      (previous === null || command.change.type === "confirmed")
    )
  }

  static change(
    previous: BudgetSnapshot | null,
    input: BudgetChangeValue,
    context: BudgetContext,
  ): BudgetEntity | ConflictError {
    const next = new BudgetChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("budget_revision_conflict")
    }

    if (previous?.status === "cancelled") {
      return new ConflictError("budget_cancelled")
    }

    if (previous) {
      if (
        previous.id !== next.id ||
        !sameScope(previous.scope, next.scope) ||
        !sameJson(previous.fiscal_year, next.fiscal_year)
      ) {
        return new ConflictError("invalid_budget_transition")
      }
    } else {
      if (next.change.type !== "drafted") {
        return new ConflictError("invalid_budget_transition")
      }

      const taken = context.others.some(
        (other) =>
          other.id !== next.id &&
          other.status !== "cancelled" &&
          sameScope(other.scope, next.scope) &&
          overlaps(other.fiscal_year, next.fiscal_year),
      )

      if (taken) {
        return new ConflictError("budget_period_taken")
      }
    }

    if (next.reason === undefined && BudgetEntity.requiresReason(previous, next)) {
      return new ConflictError("budget_reason_required")
    }

    const type = next.change.type

    if (type !== "drafted") {
      if (previous?.status !== "draft" || !sameJson(contentOf(previous), contentOf(next))) {
        return new ConflictError("invalid_budget_transition")
      }

      if (type === "cancelled" && previous.confirmation !== null) {
        return new ConflictError("invalid_budget_transition")
      }
    }

    const total = next.lines.reduce((sum, line) => sum + BigInt(line.amount_yen), 0n)

    if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
      return new ConflictError("budget_amount_out_of_range")
    }

    const confirmation = BudgetEntity.confirm(previous, next, context)

    if (confirmation instanceof ApplicationError) {
      return confirmation
    }

    const fields: Readonly<BudgetSnapshot> = budgetSnapshotSchema.parse({
      id: next.id,
      expected_revision: next.expected_revision,
      title: next.title,
      fiscal_year: next.fiscal_year,
      scope: next.scope,
      lines: next.lines,
      change: next.change,
      ...(next.reason === undefined ? {} : { reason: next.reason }),
      status: STATUS_OF[type],
      drafted_by: type === "drafted" ? context.accountId : previous?.drafted_by,
      total_yen: Number(total),
      confirmation,
    })

    return new BudgetEntity({
      id: fields.id,
      expectedRevision: fields.expected_revision,
      title: fields.title,
      fiscalYear: fields.fiscal_year,
      scope: fields.scope,
      lines: fields.lines,
      change: fields.change,
      status: fields.status,
      draftedBy: fields.drafted_by,
      totalYen: fields.total_yen,
      confirmation: fields.confirmation,
      reason: fields.reason,
    })
  }

  /** 確定の版では直前の下書きの版に結び付いた承認を確かめ、組織の単位の版を固定する。それ以外は前の確定を残す。 */
  private static confirm(
    previous: BudgetSnapshot | null,
    next: BudgetChangeValue,
    context: BudgetContext,
  ) {
    if (next.change.type !== "confirmed") {
      return previous?.confirmation ?? null
    }

    const payload = previous && BudgetEntity.approvalPayloadOf(previous)

    if (!payload || !context.approval?.matches(next.change.application_number, payload)) {
      return new ConflictError("budget_approval_invalid")
    }

    const unit = next.scope.kind === "organization" ? context.organizationUnit : null

    if (next.scope.kind === "organization" && unit?.id !== next.scope.organization_id) {
      return new ConflictError("budget_organization_unavailable")
    }

    return {
      revision: next.expected_revision + 1,
      application_number: next.change.application_number,
      organization_unit: unit,
    }
  }
}
