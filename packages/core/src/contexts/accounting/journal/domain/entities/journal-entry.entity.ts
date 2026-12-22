import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  type JournalEvidence,
  EntryChangeValue,
} from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import type { JournalAccountSnapshot } from "@open-base/core/accounting/journal/domain/entities/journal-account.entity"
import { journalApprovalRules } from "@open-base/core/accounting/journal/lib/journal-approval-rules"
import { CheckEntryAccountsService } from "@open-base/core/accounting/journal/domain/services/check-entry-accounts.service"
import {
  type JournalCorrectionTarget,
  CheckEntryCorrectionService,
} from "@open-base/core/accounting/journal/domain/services/check-entry-correction.service"
import { ReconcileEntryTaxService } from "@open-base/core/accounting/journal/domain/services/reconcile-entry-tax.service"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"
import {
  type JournalTaxResult,
  journalTaxRules,
} from "@open-base/core/accounting/journal/lib/journal-tax-rules"

const derivedSchema = z.strictObject({
  total_minor: journalFieldRules.minorSchema,
  prepared_by: z.uuid(),
  approval: z
    .strictObject({
      application_number: journalFieldRules.applicationNumberSchema,
      entry_revision: z.number().int().min(1),
    })
    .nullable(),
  tax_result: journalTaxRules.resultSchema.nullable(),
})
type Derived = z.infer<typeof derivedSchema>
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const journalEntrySnapshotSchema = EntryChangeValue.fieldsSchema
  .extend(derivedSchema.shape)
  .refine(EntryChangeValue.isBalanced, "journal_entry_unbalanced")
  .refine(EntryChangeValue.isConsistent, "inconsistent journal entry")
export type JournalEntrySnapshot = EntryChangeValue & Derived

/** 一度に紐付ける証憑の上限。添付の確認は一度に10件までを扱う。 */
const MAX_ADDED_EVIDENCE = 10

function contentOf(source: EntryChangeValue) {
  const rest = omitKeys(source, ["expected_revision", "status", "change", "reason"])

  return rest
}

/** 下書きの訂正で足した証憑。前の版の証憑を外さずに、後ろへ足すだけにする。 */
function addedEvidence(previous: EntryChangeValue | null, next: EntryChangeValue) {
  const kept = previous?.evidence ?? []
  if (!sameJson(next.evidence.slice(0, kept.length), kept)) {
    return null
  }
  const added = next.evidence.slice(kept.length)
  return added.length <= MAX_ADDED_EVIDENCE ? added : null
}

function allowsTransition(previous: EntryChangeValue, next: EntryChangeValue) {
  switch (next.change.type) {
    case "drafted":
      return false
    case "revised":
      return sameJson(previous.source, next.source) && sameJson(previous.corrects, next.corrects)
    case "posted":
    case "discarded":
      return sameJson(contentOf(previous), contentOf(next))
  }
}

export type JournalEntryContext = Readonly<{
  accountId: string
  /** 計上の版で、直前の下書きの版を本文にした申請の承認。 */
  approval: ApprovedSubmission | null
  /** 下書きと訂正の版で、合成側が消費税の公開操作で計算した税額。 */
  tax: unknown
  /** 行が使う勘定科目の、取り消していない最新の版。 */
  accounts: readonly JournalAccountSnapshot[]
  /** 計上の版で、仕訳の日付を含む期間を締めているか。 */
  closed: boolean
  /** 訂正する元の仕訳。 */
  original: JournalCorrectionTarget | null
}>

type Props = Readonly<{
  id: string
  expectedRevision: number
  entryDate: string
  description: string
  counterparty: { id: string; revision: number; name: string } | null
  lines: {
    side: "debit" | "credit"
    account_code: string
    sub_account_code: string | null
    amount_minor: number
    role: "amount" | "tax"
    tax: {
      category: string
      taxed_on: string
      date_basis: string
      transitional: Record<string, string> | null
    } | null
    memo: string | null
  }[]
  tax: {
    price_basis: "inclusive" | "exclusive"
    rounding: "floor" | "ceil" | "half_up" | null
  } | null
  source: { context: string; record_id: string; revision: number } | null
  corrects: { entry_id: string; kind: "reversal" | "replacement" } | null
  evidence: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
  }[]
  status: "draft" | "posted" | "discarded"
  change:
    | { type: "drafted" }
    | { type: "revised" }
    | { type: "posted"; application_number: number }
    | { type: "discarded" }
  reason: string
  totalMinor: number
  preparedBy: string
  approval: { application_number: number; entry_revision: number } | null
  taxResult: JournalTaxResult | null
  addedEvidence: readonly JournalEvidence[]
  checksCounterparty: boolean
}>

/**
 * 仕訳の版。下書きは訂正でき、承認を受けた下書きの版だけを計上する。計上と取消の後は版を足さない。
 * 計上した仕訳の訂正は、取消の仕訳と新しい仕訳を、元の仕訳に結び付けて足す。
 */
export class JournalEntryEntity {
  readonly id
  readonly expectedRevision
  readonly entryDate
  readonly description
  readonly counterparty
  readonly lines
  readonly tax
  readonly source
  readonly corrects
  readonly evidence
  readonly status
  readonly change
  readonly reason
  readonly totalMinor
  readonly preparedBy
  readonly approval
  readonly taxResult
  readonly addedEvidence
  readonly checksCounterparty

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.entryDate = props.entryDate
    this.description = props.description
    this.counterparty = props.counterparty
    this.lines = props.lines
    this.tax = props.tax
    this.source = props.source
    this.corrects = props.corrects
    this.evidence = props.evidence
    this.status = props.status
    this.change = props.change
    this.reason = props.reason
    this.totalMinor = props.totalMinor
    this.preparedBy = props.preparedBy
    this.approval = props.approval
    this.taxResult = props.taxResult
    this.addedEvidence = props.addedEvidence
    this.checksCounterparty = props.checksCounterparty
    Object.freeze(this)
  }

  /** 現在の状態から履歴に残す業務項目だけを取り出す。 */
  toSnapshot() {
    return {
      id: this.id,
      expected_revision: this.expectedRevision,
      entry_date: this.entryDate,
      description: this.description,
      counterparty: this.counterparty,
      lines: this.lines,
      tax: this.tax,
      source: this.source,
      corrects: this.corrects,
      evidence: this.evidence,
      status: this.status,
      change: this.change,
      reason: this.reason,
      total_minor: this.totalMinor,
      prepared_by: this.preparedBy,
      approval: this.approval,
      tax_result: this.taxResult,
    }
  }

  /** 保存した版から、版ごとに導いた項目を除いて依頼の形に戻す。再送の比較に使う。 */
  static commandOf(snapshot: JournalEntrySnapshot): Readonly<EntryChangeValue> {
    const entries = Object.entries(snapshot).filter((entry) => !DERIVED_KEYS.includes(entry[0]))

    return EntryChangeValue.schema.parse(Object.fromEntries(entries))
  }

  /** 下書きの版を計上する申請の本文。下書きの版だけが申請に回せる。 */
  static approvalPayloadOf(snapshot: JournalEntrySnapshot) {
    if (snapshot.status !== "draft") {
      return null
    }

    return journalApprovalRules.payload("post", snapshot, {
      entry_date: snapshot.entry_date,
      description: snapshot.description,
      total_minor: snapshot.total_minor,
      line_count: snapshot.lines.length,
      counterparty: snapshot.counterparty?.name ?? null,
      corrects: snapshot.corrects
        ? `${snapshot.corrects.kind}:${snapshot.corrects.entry_id}`
        : null,
    })
  }

  static change(
    previous: JournalEntrySnapshot | null,
    input: EntryChangeValue,
    context: JournalEntryContext,
  ): JournalEntryEntity | ConflictError {
    const next = new EntryChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("journal_entry_revision_conflict")
    }

    if (previous && previous.status !== "draft") {
      return new ConflictError("journal_entry_final")
    }

    if (previous && previous.id !== next.id) {
      return new ConflictError("invalid_journal_entry_transition")
    }

    const prior = previous ? JournalEntryEntity.commandOf(previous) : null
    const allowed = prior ? allowsTransition(prior, next) : next.change.type === "drafted"
    const added = addedEvidence(prior, next)

    if (!allowed || added === null) {
      return new ConflictError("invalid_journal_entry_transition")
    }

    const drafting = next.change.type === "drafted" || next.change.type === "revised"

    if (next.change.type !== "discarded") {
      const failure =
        new CheckEntryAccountsService().checkEntryAccounts(next, context.accounts) ??
        new CheckEntryCorrectionService().checkEntryCorrection(next, context.original)

      if (failure) {
        return failure
      }
    }

    const parsed = drafting ? journalTaxRules.resultSchema.nullable().safeParse(context.tax) : null

    if (parsed && !parsed.success) {
      return new ConflictError("journal_tax_mismatch")
    }

    const tax = parsed ? parsed.data : (previous?.tax_result ?? null)

    if (parsed && new ReconcileEntryTaxService().reconcileEntryTax(next, tax)) {
      return new ConflictError("journal_tax_mismatch")
    }

    if (next.change.type === "posted" && context.closed) {
      return new ConflictError("journal_period_closed")
    }

    const approval = JournalEntryEntity.approve(previous, next, context.approval)

    if (approval instanceof ApplicationError) {
      return approval
    }

    const snapshot = journalEntrySnapshotSchema.parse({
      id: next.id,
      expected_revision: next.expected_revision,
      entry_date: next.entry_date,
      description: next.description,
      counterparty: next.counterparty,
      lines: next.lines,
      tax: next.tax,
      source: next.source,
      corrects: next.corrects,
      evidence: next.evidence,
      status: next.status,
      change: next.change,
      reason: next.reason,
      total_minor: Number(EntryChangeValue.sides(next.lines).debit),
      prepared_by: drafting ? context.accountId : previous?.prepared_by,
      approval,
      tax_result: tax,
    })

    return new JournalEntryEntity({
      id: snapshot.id,
      expectedRevision: snapshot.expected_revision,
      entryDate: snapshot.entry_date,
      description: snapshot.description,
      counterparty: snapshot.counterparty,
      lines: snapshot.lines,
      tax: snapshot.tax,
      source: snapshot.source,
      corrects: snapshot.corrects,
      evidence: snapshot.evidence,
      status: snapshot.status,
      change: snapshot.change,
      reason: snapshot.reason,
      totalMinor: snapshot.total_minor,
      preparedBy: snapshot.prepared_by,
      approval: snapshot.approval,
      taxResult: snapshot.tax_result,
      addedEvidence: added,
      checksCounterparty: drafting && next.counterparty !== null,
    })
  }

  /** 計上の版では、直前の下書きの版を本文にした承認を確かめる。 */
  private static approve(
    previous: JournalEntrySnapshot | null,
    next: EntryChangeValue,
    approval: ApprovedSubmission | null,
  ) {
    if (next.change.type !== "posted") {
      return null
    }

    const payload = previous && JournalEntryEntity.approvalPayloadOf(previous)

    if (!payload || !approval?.matches(next.change.application_number, payload)) {
      return new ConflictError("journal_approval_invalid")
    }

    return {
      application_number: next.change.application_number,
      entry_revision: payload.journal_record_revision,
    }
  }
}
