import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  budgetApplicationNumberSchema,
  budgetCommandSchema,
  budgetFieldsSchema,
  budgetYenSchema,
  isWellFormedBudget,
  type BudgetCommand,
} from "@open-base/core/accounting/budget/domain/budget-command"
import { budgetApprovalPayload } from "@open-base/core/accounting/budget/domain/budget-approval"

/** 確定の版に固定する組織の単位の版。合成側がCompanyの公開操作で確定する日の状態を読む。 */
export const budgetOrganizationUnitSchema = z.strictObject({
  id: z.uuid(),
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
  application_number: budgetApplicationNumberSchema,
  organization_unit: budgetOrganizationUnitSchema.nullable(),
})

const derivedSchema = z.strictObject({
  status: z.enum(["draft", "confirmed", "cancelled"]),
  /** 最後の下書きの版を記録した人のアカウント。確定の承認は、この人以外の判断を求める。 */
  drafted_by: z.uuid(),
  total_yen: budgetYenSchema,
  confirmation: confirmationSchema.nullable(),
})
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

const STATUS_OF = { drafted: "draft", confirmed: "confirmed", cancelled: "cancelled" } as const

export const budgetSnapshotSchema = budgetFieldsSchema
  .extend(derivedSchema.shape)
  .refine(isWellFormedBudget, "invalid budget")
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

export type BudgetFailure =
  | "budget_revision_conflict"
  | "invalid_budget_transition"
  | "budget_cancelled"
  | "budget_period_taken"
  | "budget_approval_invalid"
  | "budget_organization_unavailable"
  | "budget_amount_out_of_range"
  | "budget_reason_required"

/** 保存した版から利用者が送った版を取り出す。再送の比較に使う。 */
export function budgetCommandOf(snapshot: BudgetSnapshot): BudgetCommand {
  const entries = Object.entries(snapshot).filter(([key]) => !DERIVED_KEYS.includes(key))
  return budgetCommandSchema.parse(Object.fromEntries(entries))
}

/** 下書きの版を承認に回す本文。下書きでなければ無い。 */
export function budgetApprovalPayloadOf(snapshot: BudgetSnapshot) {
  if (snapshot.status !== "draft") return null
  const { fiscal_year: year, scope } = snapshot
  return budgetApprovalPayload(snapshot, {
    title: snapshot.title,
    fiscal_year: `${year.starts_month}..${year.ends_month}`,
    scope: scope.kind === "company" ? "company" : `organization:${scope.organization_id}`,
    lines: snapshot.lines.length,
    total_yen: snapshot.total_yen,
  })
}

/**
 * 版に理由が要るか。確定の版と、確定した予算に足す補正の下書きは、承認を受けた予算を変える版なので理由を省けない。
 * 一度も確定していない予算の下書きと取消は、危険度の低い下書きとして理由を省ける。
 */
export function requiresBudgetReason(previous: BudgetSnapshot | null, command: BudgetCommand) {
  return command.change.type === "confirmed" || (previous?.confirmation ?? null) !== null
}

/**
 * 消せる予算か。一度も確定していない予算（下書きと取り消した下書き）だけを消せる。確定した予算は、補正の下書きが
 * 最新の版でも、確定の版を残すために消さない。
 */
export function isDeletableBudget(latest: BudgetSnapshot) {
  return latest.confirmation === null && latest.status !== "confirmed"
}

/** 組織の単位を Company で確かめる版か。最初の版で今日あることを、確定の版で確定する日の版を確かめる。 */
export function requiresBudgetOrganizationUnit(
  previous: BudgetSnapshot | null,
  command: BudgetCommand,
) {
  return (
    command.scope.kind === "organization" &&
    (previous === null || command.change.type === "confirmed")
  )
}

const contentOf = (value: BudgetCommand | BudgetSnapshot) =>
  JSON.stringify([value.title, value.fiscal_year, value.scope, value.lines])
const sameScope = (left: BudgetCommand["scope"], right: BudgetCommand["scope"]) =>
  JSON.stringify(left) === JSON.stringify(right)
const overlaps = (left: BudgetCommand["fiscal_year"], right: BudgetCommand["fiscal_year"]) =>
  left.starts_month <= right.ends_month && right.starts_month <= left.ends_month

export type BudgetContext = Readonly<{
  accountId: string
  /** 確定の版で、直前の下書きの版を本文にした承認。 */
  approval: ApprovedSubmission | null
  /** 組織の単位の今日の版。`requiresBudgetOrganizationUnit` が真の版で合成側が読む。 */
  organizationUnit: BudgetOrganizationUnit | null
  /** 同じ組織の単位で年度が重なる、取り消していない他の予算の最新の版。 */
  others: readonly BudgetSnapshot[]
}>

/**
 * 予算の版。下書きは何度でも直せ、確定は直前の下書きの版を本文にした承認を、その下書きを記録した人以外が
 * 判断したときだけ足せる。確定の版は下書きの内容を変えない。補正は確定した予算に下書きを足し、承認を受けて
 * 確定するまで前の確定の版が有効なまま残る。取消は一度も確定していない下書きだけで、取り消した予算には版を
 * 足さない。年度と組織の単位は最初の版から変えず、同じ組織の単位で年度が重なる予算は一つだけ。
 */
export class BudgetEntity {
  private constructor(readonly snapshot: Readonly<BudgetSnapshot>) {
    Object.freeze(this)
  }

  static change(
    previous: BudgetSnapshot | null,
    input: BudgetCommand,
    context: BudgetContext,
  ): BudgetEntity | BudgetFailure {
    const next = budgetCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "budget_revision_conflict"
    if (previous?.status === "cancelled") return "budget_cancelled"
    if (previous) {
      if (
        previous.id !== next.id ||
        !sameScope(previous.scope, next.scope) ||
        JSON.stringify(previous.fiscal_year) !== JSON.stringify(next.fiscal_year)
      )
        return "invalid_budget_transition"
    } else {
      if (next.change.type !== "drafted") return "invalid_budget_transition"
      const taken = context.others.some(
        (other) =>
          other.id !== next.id &&
          other.status !== "cancelled" &&
          sameScope(other.scope, next.scope) &&
          overlaps(other.fiscal_year, next.fiscal_year),
      )
      if (taken) return "budget_period_taken"
    }
    if (next.reason === undefined && requiresBudgetReason(previous, next))
      return "budget_reason_required"
    const { type } = next.change
    if (type !== "drafted") {
      if (previous?.status !== "draft" || contentOf(previous) !== contentOf(next))
        return "invalid_budget_transition"
      if (type === "cancelled" && previous.confirmation !== null) return "invalid_budget_transition"
    }
    const total = next.lines.reduce((sum, line) => sum + BigInt(line.amount_yen), 0n)
    if (total > BigInt(Number.MAX_SAFE_INTEGER)) return "budget_amount_out_of_range"
    const confirmation = BudgetEntity.confirm(previous, next, context)
    if (typeof confirmation === "string") return confirmation
    return new BudgetEntity(
      budgetSnapshotSchema.parse({
        ...next,
        status: STATUS_OF[type],
        drafted_by: type === "drafted" ? context.accountId : previous?.drafted_by,
        total_yen: Number(total),
        confirmation,
      }),
    )
  }

  /** 確定の版では直前の下書きの版に結び付いた承認を確かめ、組織の単位の版を固定する。それ以外は前の確定を残す。 */
  private static confirm(
    previous: BudgetSnapshot | null,
    next: BudgetCommand,
    context: BudgetContext,
  ) {
    if (next.change.type !== "confirmed") return previous?.confirmation ?? null
    const payload = previous && budgetApprovalPayloadOf(previous)
    if (!payload || !context.approval?.matches(next.change.application_number, payload))
      return "budget_approval_invalid" as const
    const unit = next.scope.kind === "organization" ? context.organizationUnit : null
    if (next.scope.kind === "organization" && unit?.id !== next.scope.organization_id)
      return "budget_organization_unavailable" as const
    return {
      revision: next.expected_revision + 1,
      application_number: next.change.application_number,
      organization_unit: unit,
    }
  }
}
