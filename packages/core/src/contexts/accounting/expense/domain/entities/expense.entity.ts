import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  expenseCommandSchema,
  expenseFieldsSchema,
  isConsistentExpense,
  type ExpenseCommand,
  type ExpenseEvidence,
} from "@open-base/core/accounting/expense/domain/expense-command"
import { expenseApprovalPayload } from "@open-base/core/accounting/expense/domain/expense-approval"
import { reconcileExpenseTax } from "@open-base/core/accounting/expense/domain/policies/reconcile-expense-tax.policy"
import {
  daysBetween,
  expenseApplicationNumberSchema,
  expenseDateSchema,
  expensePositiveMinorSchema,
} from "@open-base/core/accounting/expense/domain/schemas/expense-field.schema"
import {
  expenseDeductionSchema,
  expenseSupplierSchema,
  expenseTaxPeriodSchema,
  expenseTaxResultSchema,
} from "@open-base/core/accounting/expense/domain/schemas/expense-tax.schema"

const accountIdSchema = z.string().min(1).max(100)

/** 下書きと訂正の版で、合成側が消費税の公開操作で求めた支払先の登録、税額、控除の割合。 */
const taxingSchema = z.strictObject({
  supplier: expenseSupplierSchema,
  tax: expenseTaxResultSchema,
  deductions: z.array(expenseDeductionSchema).max(20),
  tax_period: expenseTaxPeriodSchema.nullable(),
})

const approvalSchema = z
  .strictObject({
    application_number: expenseApplicationNumberSchema,
    expense_revision: z.number().int().min(1),
  })
  .nullable()

const derivedSchema = z.strictObject({
  /** 立て替えた従業員。最初の版を記録した在籍する従業員で、変えない。 */
  claimant: z.strictObject({ account_id: accountIdSchema, employee_id: accountIdSchema }),
  /** 証憑ごとの入力の記録。版に足した日と、受け取った日からの日数。 */
  inputs: z
    .array(z.strictObject({ attached_on: expenseDateSchema, input_days: z.number().int().min(0) }))
    .max(10),
  supplier: expenseSupplierSchema,
  tax_result: expenseTaxResultSchema,
  deductions: z.array(expenseDeductionSchema).max(20),
  tax_period: expenseTaxPeriodSchema.nullable(),
  total_minor: expensePositiveMinorSchema,
  prepared_by: accountIdSchema,
  approval: approvalSchema,
  voiding: approvalSchema,
})
type Derived = z.infer<typeof derivedSchema>
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const expenseSnapshotSchema = expenseFieldsSchema
  .extend(derivedSchema.shape)
  .refine(isConsistentExpense, "inconsistent expense")
  .refine((expense) => expense.total_minor === expense.tax_result.total_minor, "expense total")
  .refine((expense) => expense.inputs.length === expense.evidence.length, "expense inputs")
export type ExpenseSnapshot = ExpenseCommand & Derived

export type ExpenseFailure =
  | "expense_revision_conflict"
  | "expense_final"
  | "invalid_expense_transition"
  | "expense_claimant_only"
  | "expense_settlement_forbidden"
  | "expense_self_settlement"
  | "expense_tax_mismatch"
  | "expense_evidence_received_after_input"
  | "expense_correction_invalid"
  | "expense_approval_invalid"

/** 取り消した経費を直して申請し直すときの、元の経費の最新の版。 */
export type ExpenseCorrectedTarget = Readonly<{
  status: ExpenseCommand["status"]
  claimant_account_id: string
  attachment_ids: readonly string[]
}>

/** 保存した版から、版ごとに導いた項目を除いて依頼の形に戻す。再送の比較に使う。 */
export function expenseCommandOf(snapshot: ExpenseSnapshot): ExpenseCommand {
  const entries = Object.entries(snapshot).filter(([key]) => !DERIVED_KEYS.includes(key))
  return expenseCommandSchema.parse(Object.fromEntries(entries))
}

/** 下書きの版は承認を、承認した版は取消を申請する本文。他の版は申請に回せない。 */
export function expenseApprovalPayloadOf(snapshot: ExpenseSnapshot) {
  const action =
    snapshot.status === "draft" ? "approve" : snapshot.status === "approved" ? "void" : null
  if (action === null) return null
  return expenseApprovalPayload(action, snapshot, {
    claimant: snapshot.claimant.employee_id,
    spent_on: snapshot.spent_on,
    payee: snapshot.payee.name,
    supplier: snapshot.supplier.status,
    purpose: snapshot.purpose,
    total_minor: snapshot.total_minor,
    tax_minor: snapshot.tax_result.tax_minor,
    evidence_count: snapshot.evidence.length,
    corrects: snapshot.corrects?.expense_id ?? null,
  })
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function contentOf({
  expected_revision: _r,
  status: _s,
  change: _c,
  reason: _x,
  ...rest
}: ExpenseCommand) {
  return rest
}

function allowsTransition(previous: ExpenseCommand, next: ExpenseCommand) {
  switch (next.change.type) {
    case "drafted":
      return false
    case "revised":
      return (
        previous.status === "draft" &&
        same(previous.corrects, next.corrects) &&
        same(next.evidence.slice(0, previous.evidence.length), previous.evidence)
      )
    case "approved":
    case "discarded":
      return previous.status === "draft" && same(contentOf(previous), contentOf(next))
    case "reimbursed":
    case "voided":
      return previous.status === "approved" && same(contentOf(previous), contentOf(next))
  }
}

export type ExpenseContext = Readonly<{
  accountId: string
  employeeId: string
  /** 会社の営業日。新しく足した証憑の入力の日にする。 */
  today: string
  /** 承認した経費の取消と払い戻しの記録、他人の経費の承認の記録と取り下げをする権限を持つか。 */
  settles: boolean
  /** 承認と取消の版で、直前の版を本文にした申請の承認。 */
  approval: ApprovedSubmission | null
  /** 下書きと訂正の版で、合成側が消費税の公開操作で求めた登録、税額、控除の割合。 */
  drafting: unknown
  /** 取り消した経費を直して申請し直すときの元の経費。 */
  corrected: ExpenseCorrectedTarget | null
}>

/**
 * 経費の版。立て替えた従業員だけが下書きを足して訂正し、本人以外の承認を受けた下書きの版だけを承認の版に
 * する。承認した版の内容は変えず、払い戻した事実の記録か、承認を受けた取消と申請し直しで直す。証憑は
 * 外さずに後ろへ足し、足した日を入力の日として残す。
 */
export class ExpenseEntity {
  private constructor(
    readonly snapshot: Readonly<ExpenseSnapshot>,
    /** この版で新しく結ぶ証憑。Systemの添付と版の追記と同じバッチで照合して紐付ける。 */
    readonly addedEvidence: readonly ExpenseEvidence[],
    /** 取り消した元の経費で結んでいた証憑のうち、この版でも結ぶもの。 */
    readonly reusedAttachmentIds: ReadonlySet<string>,
    /** 支払先の取引先と消費税の登録情報を、版の追記と同じバッチで確かめるか。 */
    readonly checksPayee: boolean,
  ) {
    Object.freeze(this)
  }

  static change(
    previous: ExpenseSnapshot | null,
    input: ExpenseCommand,
    context: ExpenseContext,
  ): ExpenseEntity | ExpenseFailure {
    const next = expenseCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "expense_revision_conflict"
    if (
      previous &&
      (previous.status === "voided" ||
        previous.status === "discarded" ||
        previous.status === "reimbursed" ||
        (previous.status === "approved" &&
          next.change.type !== "reimbursed" &&
          next.change.type !== "voided"))
    )
      return "expense_final"
    if (previous && previous.id !== next.id) return "invalid_expense_transition"
    const prior = previous ? expenseCommandOf(previous) : null
    const allowed = prior ? allowsTransition(prior, next) : next.change.type === "drafted"
    if (!allowed) return "invalid_expense_transition"
    const claimant = previous?.claimant ?? {
      account_id: context.accountId,
      employee_id: context.employeeId,
    }
    const denied = ExpenseEntity.deny(next, claimant.account_id === context.accountId, context)
    if (denied) return denied
    const { type } = next.change
    const drafting = type === "drafted" || type === "revised"
    const added = next.evidence.slice(prior?.evidence.length ?? 0)
    const inputs = [
      ...(previous?.inputs ?? []),
      ...added.map((item) => ({
        attached_on: context.today,
        input_days: daysBetween(item.received_on, context.today),
      })),
    ]
    if (inputs.some((item) => item.input_days < 0)) return "expense_evidence_received_after_input"
    const computed = drafting ? taxingSchema.safeParse(context.drafting) : null
    if (computed && !computed.success) return "expense_tax_mismatch"
    const taxing = computed?.data ?? {
      supplier: previous?.supplier,
      tax: previous?.tax_result,
      deductions: previous?.deductions,
      tax_period: previous?.tax_period ?? null,
    }
    if (!taxing.supplier || !taxing.tax || !taxing.deductions) return "invalid_expense_transition"
    if (computed && reconcileExpenseTax(next, computed.data)) return "expense_tax_mismatch"
    const corrected = type === "drafted" && next.corrects ? context.corrected : null
    if (
      type === "drafted" &&
      next.corrects &&
      (corrected?.status !== "voided" || corrected.claimant_account_id !== claimant.account_id)
    )
      return "expense_correction_invalid"
    const approval = ExpenseEntity.approve(previous, next, context.approval)
    if (approval === "expense_approval_invalid") return approval
    const snapshot = expenseSnapshotSchema.parse({
      ...next,
      claimant,
      inputs,
      supplier: taxing.supplier,
      tax_result: taxing.tax,
      deductions: taxing.deductions,
      tax_period: taxing.tax_period,
      total_minor: taxing.tax.total_minor,
      prepared_by: drafting ? context.accountId : previous?.prepared_by,
      approval: type === "approved" ? approval : (previous?.approval ?? null),
      voiding: type === "voided" ? approval : null,
    })
    const reused = new Set(
      added.flatMap((item) =>
        corrected?.attachment_ids.includes(item.attachment_id) ? [item.attachment_id] : [],
      ),
    )
    return new ExpenseEntity(snapshot, added, reused, drafting)
  }

  /**
   * 下書きと訂正は立て替えた本人だけ。承認の記録と取り下げは本人か精算の権限を持つ人、払い戻しの記録と
   * 取消は精算の権限を持つ本人以外の人。
   */
  private static deny(next: ExpenseCommand, own: boolean, context: ExpenseContext) {
    switch (next.change.type) {
      case "drafted":
      case "revised":
        return own ? null : ("expense_claimant_only" as const)
      case "approved":
      case "discarded":
        return own || context.settles ? null : ("expense_settlement_forbidden" as const)
      case "reimbursed":
        if (!context.settles) return "expense_settlement_forbidden" as const
        return own ? ("expense_self_settlement" as const) : null
      case "voided":
        return context.settles ? null : ("expense_settlement_forbidden" as const)
    }
  }

  /** 承認と取消の版では、直前の版を本文にした承認を確かめる。 */
  private static approve(
    previous: ExpenseSnapshot | null,
    next: ExpenseCommand,
    approval: ApprovedSubmission | null,
  ) {
    if (next.change.type !== "approved" && next.change.type !== "voided") return null
    const payload = previous && expenseApprovalPayloadOf(previous)
    if (!payload || !approval?.matches(next.change.application_number, payload))
      return "expense_approval_invalid" as const
    return {
      application_number: next.change.application_number,
      expense_revision: payload.expense_record_revision,
    }
  }
}
