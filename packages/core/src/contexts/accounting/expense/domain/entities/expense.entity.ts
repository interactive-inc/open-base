import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  type ExpenseEvidence,
  ExpenseChangeValue,
} from "@open-base/core/accounting/expense/domain/values/expense-change.value"
import { expenseApprovalRules } from "@open-base/core/accounting/expense/lib/expense-approval-rules"
import { ReconcileExpenseTaxService } from "@open-base/core/accounting/expense/domain/services/reconcile-expense-tax.service"
import { expenseFieldRules } from "@open-base/core/accounting/expense/lib/expense-field-rules"
import {
  type ExpenseTaxResult,
  expenseTaxRules,
} from "@open-base/core/accounting/expense/lib/expense-tax-rules"

const accountIdSchema = z.string().min(1).max(100)

/** 下書きと訂正の版で、合成側が消費税の公開操作で求めた支払先の登録、税額、控除の割合。 */
const taxingSchema = z.strictObject({
  supplier: expenseTaxRules.supplierSchema,
  tax: expenseTaxRules.resultSchema,
  deductions: z.array(expenseTaxRules.deductionSchema).max(20),
  tax_period: expenseTaxRules.periodSchema.nullable(),
})

const approvalSchema = z
  .strictObject({
    application_number: expenseFieldRules.applicationNumberSchema,
    expense_revision: z.number().int().min(1),
  })
  .nullable()

const derivedSchema = z.strictObject({
  /** 立て替えた従業員。最初の版を記録した在籍する従業員で、変えない。 */
  claimant: z.strictObject({ account_id: accountIdSchema, employee_id: accountIdSchema }),
  /** 証憑ごとの入力の記録。版に足した日と、受け取った日からの日数。 */
  inputs: z
    .array(
      z.strictObject({
        attached_on: expenseFieldRules.dateSchema,
        input_days: z.number().int().min(0),
      }),
    )
    .max(10),
  supplier: expenseTaxRules.supplierSchema,
  tax_result: expenseTaxRules.resultSchema,
  deductions: z.array(expenseTaxRules.deductionSchema).max(20),
  tax_period: expenseTaxRules.periodSchema.nullable(),
  total_minor: expenseFieldRules.positiveMinorSchema,
  prepared_by: accountIdSchema,
  approval: approvalSchema,
  voiding: approvalSchema,
})
type Derived = z.infer<typeof derivedSchema>
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const expenseSnapshotSchema = ExpenseChangeValue.fieldsSchema
  .extend(derivedSchema.shape)
  .refine(ExpenseChangeValue.isConsistent, "inconsistent expense")
  .refine((expense) => expense.total_minor === expense.tax_result.total_minor, "expense total")
  .refine((expense) => expense.inputs.length === expense.evidence.length, "expense inputs")
export type ExpenseSnapshot = ExpenseChangeValue & Derived

/** 取り消した経費を直して申請し直すときの、元の経費の最新の版。 */
export type ExpenseCorrectedTarget = Readonly<{
  status: ExpenseChangeValue["status"]
  claimant_account_id: string
  attachment_ids: readonly string[]
}>

function contentOf(source: ExpenseChangeValue) {
  const rest = omitKeys(source, ["expected_revision", "status", "change", "reason"])

  return rest
}

function allowsTransition(previous: ExpenseChangeValue, next: ExpenseChangeValue) {
  switch (next.change.type) {
    case "drafted":
      return false
    case "revised":
      return (
        previous.status === "draft" &&
        sameJson(previous.corrects, next.corrects) &&
        sameJson(next.evidence.slice(0, previous.evidence.length), previous.evidence)
      )
    case "approved":
    case "discarded":
      return previous.status === "draft" && sameJson(contentOf(previous), contentOf(next))
    case "reimbursed":
    case "voided":
      return previous.status === "approved" && sameJson(contentOf(previous), contentOf(next))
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

type Props = Readonly<{
  id: string
  expectedRevision: number
  spentOn: string
  payee: {
    name: string
    registration_number: string | null
    counterparty: { id: string; revision: number; name: string } | null
  }
  purpose: string
  accountCode: string | null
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
  claimant: { account_id: string; employee_id: string }
  inputs: { attached_on: string; input_days: number }[]
  supplier: {
    status: "registered" | "unregistered"
    registration_number: string | null
    basis: "profile" | "receipt"
    profile: { id: string; revision: number } | null
  }
  taxResult: ExpenseTaxResult
  deductions: {
    group: number
    rule_version: string
    cap_version: string | null
    reason: "registered" | "unregistered" | "records_missing" | "not_taxable"
    portions: { inclusive_minor: number; ratio: { numerator: number; denominator: number } }[]
  }[]
  taxPeriod: { starts_on: string; prior_inclusive_minor: number } | null
  totalMinor: number
  preparedBy: string
  approval: { application_number: number; expense_revision: number } | null
  voiding: { application_number: number; expense_revision: number } | null
  addedEvidence: readonly ExpenseEvidence[]
  reusedAttachmentIds: ReadonlySet<string>
  checksPayee: boolean
}>

/**
 * 経費の版。立て替えた従業員だけが下書きを足して訂正し、本人以外の承認を受けた下書きの版だけを承認の版に
 * する。承認した版の内容は変えず、払い戻した事実の記録か、承認を受けた取消と申請し直しで直す。証憑は
 * 外さずに後ろへ足し、足した日を入力の日として残す。
 */
export class ExpenseEntity {
  readonly id
  readonly expectedRevision
  readonly spentOn
  readonly payee
  readonly purpose
  readonly accountCode
  readonly lines
  readonly evidence
  readonly corrects
  readonly note
  readonly status
  readonly change
  readonly reason
  readonly claimant
  readonly inputs
  readonly supplier
  readonly taxResult
  readonly deductions
  readonly taxPeriod
  readonly totalMinor
  readonly preparedBy
  readonly approval
  readonly voiding
  readonly addedEvidence
  readonly reusedAttachmentIds
  readonly checksPayee

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.spentOn = props.spentOn
    this.payee = props.payee
    this.purpose = props.purpose
    this.accountCode = props.accountCode
    this.lines = props.lines
    this.evidence = props.evidence
    this.corrects = props.corrects
    this.note = props.note
    this.status = props.status
    this.change = props.change
    this.reason = props.reason
    this.claimant = props.claimant
    this.inputs = props.inputs
    this.supplier = props.supplier
    this.taxResult = props.taxResult
    this.deductions = props.deductions
    this.taxPeriod = props.taxPeriod
    this.totalMinor = props.totalMinor
    this.preparedBy = props.preparedBy
    this.approval = props.approval
    this.voiding = props.voiding
    this.addedEvidence = props.addedEvidence
    this.reusedAttachmentIds = props.reusedAttachmentIds
    this.checksPayee = props.checksPayee
    Object.freeze(this)
  }

  /** 現在の状態から履歴に残す業務項目だけを取り出す。 */
  toSnapshot() {
    return {
      id: this.id,
      expected_revision: this.expectedRevision,
      spent_on: this.spentOn,
      payee: this.payee,
      purpose: this.purpose,
      account_code: this.accountCode,
      lines: this.lines,
      evidence: this.evidence,
      corrects: this.corrects,
      note: this.note,
      status: this.status,
      change: this.change,
      reason: this.reason,
      claimant: this.claimant,
      inputs: this.inputs,
      supplier: this.supplier,
      tax_result: this.taxResult,
      deductions: this.deductions,
      tax_period: this.taxPeriod,
      total_minor: this.totalMinor,
      prepared_by: this.preparedBy,
      approval: this.approval,
      voiding: this.voiding,
    }
  }

  /** 保存した版から、版ごとに導いた項目を除いて依頼の形に戻す。再送の比較に使う。 */
  static commandOf(snapshot: ExpenseSnapshot): Readonly<ExpenseChangeValue> {
    const entries = Object.entries(snapshot).filter((entry) => !DERIVED_KEYS.includes(entry[0]))

    return ExpenseChangeValue.schema.parse(Object.fromEntries(entries))
  }

  /** 下書きの版は承認を、承認した版は取消を申請する本文。他の版は申請に回せない。 */
  static approvalPayloadOf(snapshot: ExpenseSnapshot) {
    const action =
      snapshot.status === "draft" ? "approve" : snapshot.status === "approved" ? "void" : null

    if (action === null) {
      return null
    }

    return expenseApprovalRules.payload(action, snapshot, {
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

  static change(
    previous: ExpenseSnapshot | null,
    input: ExpenseChangeValue,
    context: ExpenseContext,
  ): ExpenseEntity | ConflictError {
    const next = new ExpenseChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("expense_revision_conflict")
    }

    if (
      previous &&
      (previous.status === "voided" ||
        previous.status === "discarded" ||
        previous.status === "reimbursed" ||
        (previous.status === "approved" &&
          next.change.type !== "reimbursed" &&
          next.change.type !== "voided"))
    ) {
      return new ConflictError("expense_final")
    }

    if (previous && previous.id !== next.id) {
      return new ConflictError("invalid_expense_transition")
    }

    const prior = previous ? ExpenseEntity.commandOf(previous) : null
    const allowed = prior ? allowsTransition(prior, next) : next.change.type === "drafted"

    if (!allowed) {
      return new ConflictError("invalid_expense_transition")
    }

    const claimant = previous?.claimant ?? {
      account_id: context.accountId,
      employee_id: context.employeeId,
    }

    const denied = ExpenseEntity.deny(next, claimant.account_id === context.accountId, context)

    if (denied) {
      return denied
    }

    const type = next.change.type
    const drafting = type === "drafted" || type === "revised"
    const added = next.evidence.slice(prior?.evidence.length ?? 0)

    const inputs = [
      ...(previous?.inputs ?? []),
      ...added.map((item) => ({
        attached_on: context.today,
        input_days: expenseFieldRules.daysBetween(item.received_on, context.today),
      })),
    ]

    if (inputs.some((item) => item.input_days < 0)) {
      return new ConflictError("expense_evidence_received_after_input")
    }

    const computed = drafting ? taxingSchema.safeParse(context.drafting) : null

    if (computed && !computed.success) {
      return new ConflictError("expense_tax_mismatch")
    }

    const taxing = computed?.data ?? {
      supplier: previous?.supplier,
      tax: previous?.tax_result,
      deductions: previous?.deductions,
      tax_period: previous?.tax_period ?? null,
    }

    if (!taxing.supplier || !taxing.tax || !taxing.deductions) {
      return new ConflictError("invalid_expense_transition")
    }

    if (computed && new ReconcileExpenseTaxService().reconcileExpenseTax(next, computed.data)) {
      return new ConflictError("expense_tax_mismatch")
    }

    const corrected = type === "drafted" && next.corrects ? context.corrected : null

    if (
      type === "drafted" &&
      next.corrects &&
      (corrected?.status !== "voided" || corrected.claimant_account_id !== claimant.account_id)
    ) {
      return new ConflictError("expense_correction_invalid")
    }

    const approval = ExpenseEntity.approve(previous, next, context.approval)

    if (approval instanceof ApplicationError) {
      return approval
    }

    const snapshot = expenseSnapshotSchema.parse({
      id: next.id,
      expected_revision: next.expected_revision,
      spent_on: next.spent_on,
      payee: next.payee,
      purpose: next.purpose,
      account_code: next.account_code,
      lines: next.lines,
      evidence: next.evidence,
      corrects: next.corrects,
      note: next.note,
      status: next.status,
      change: next.change,
      reason: next.reason,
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

    return new ExpenseEntity({
      id: snapshot.id,
      expectedRevision: snapshot.expected_revision,
      spentOn: snapshot.spent_on,
      payee: snapshot.payee,
      purpose: snapshot.purpose,
      accountCode: snapshot.account_code,
      lines: snapshot.lines,
      evidence: snapshot.evidence,
      corrects: snapshot.corrects,
      note: snapshot.note,
      status: snapshot.status,
      change: snapshot.change,
      reason: snapshot.reason,
      claimant: snapshot.claimant,
      inputs: snapshot.inputs,
      supplier: snapshot.supplier,
      taxResult: snapshot.tax_result,
      deductions: snapshot.deductions,
      taxPeriod: snapshot.tax_period,
      totalMinor: snapshot.total_minor,
      preparedBy: snapshot.prepared_by,
      approval: snapshot.approval,
      voiding: snapshot.voiding,
      addedEvidence: added,
      reusedAttachmentIds: reused,
      checksPayee: drafting,
    })
  }

  /**
   * 下書きと訂正は立て替えた本人だけ。承認の記録と取り下げは本人か精算の権限を持つ人、払い戻しの記録と
   * 取消は精算の権限を持つ本人以外の人。
   */
  private static deny(next: ExpenseChangeValue, own: boolean, context: ExpenseContext) {
    switch (next.change.type) {
      case "drafted":
      case "revised":
        return own ? null : new ConflictError("expense_claimant_only")
      case "approved":
      case "discarded":
        return own || context.settles ? null : new ConflictError("expense_settlement_forbidden")
      case "reimbursed":
        if (!context.settles) {
          return new ConflictError("expense_settlement_forbidden")
        }

        return own ? new ConflictError("expense_self_settlement") : null
      case "voided":
        return context.settles ? null : new ConflictError("expense_settlement_forbidden")
    }
  }

  /** 承認と取消の版では、直前の版を本文にした承認を確かめる。 */
  private static approve(
    previous: ExpenseSnapshot | null,
    next: ExpenseChangeValue,
    approval: ApprovedSubmission | null,
  ) {
    if (next.change.type !== "approved" && next.change.type !== "voided") {
      return null
    }

    const payload = previous && ExpenseEntity.approvalPayloadOf(previous)

    if (!payload || !approval?.matches(next.change.application_number, payload)) {
      return new ConflictError("expense_approval_invalid")
    }

    return {
      application_number: next.change.application_number,
      expense_revision: payload.expense_record_revision,
    }
  }
}
