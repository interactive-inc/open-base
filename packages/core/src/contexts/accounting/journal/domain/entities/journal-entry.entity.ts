import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  isBalancedJournalEntry,
  isConsistentJournalEntry,
  journalEntryCommandSchema,
  journalEntryFieldsSchema,
  journalSides,
  type JournalEntryCommand,
  type JournalEvidence,
} from "@open-base/core/accounting/journal/domain/entry-command"
import type { JournalAccountSnapshot } from "@open-base/core/accounting/journal/domain/entities/journal-account.entity"
import { journalApprovalPayload } from "@open-base/core/accounting/journal/domain/journal-approval"
import { checkEntryAccounts } from "@open-base/core/accounting/journal/domain/policies/check-entry-accounts.policy"
import {
  checkEntryCorrection,
  type JournalCorrectionTarget,
} from "@open-base/core/accounting/journal/domain/policies/check-entry-correction.policy"
import { reconcileEntryTax } from "@open-base/core/accounting/journal/domain/policies/reconcile-entry-tax.policy"
import {
  journalApplicationNumberSchema,
  journalMinorSchema,
} from "@open-base/core/accounting/journal/domain/schemas/journal-field.schema"
import { journalTaxResultSchema } from "@open-base/core/accounting/journal/domain/schemas/journal-tax.schema"

const derivedSchema = z.strictObject({
  total_minor: journalMinorSchema,
  prepared_by: z.uuid(),
  approval: z
    .strictObject({
      application_number: journalApplicationNumberSchema,
      entry_revision: z.number().int().min(1),
    })
    .nullable(),
  tax_result: journalTaxResultSchema.nullable(),
})
type Derived = z.infer<typeof derivedSchema>
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const journalEntrySnapshotSchema = journalEntryFieldsSchema
  .extend(derivedSchema.shape)
  .refine(isBalancedJournalEntry, "journal_entry_unbalanced")
  .refine(isConsistentJournalEntry, "inconsistent journal entry")
export type JournalEntrySnapshot = JournalEntryCommand & Derived

export type JournalEntryFailure =
  | "journal_entry_revision_conflict"
  | "journal_entry_final"
  | "invalid_journal_entry_transition"
  | "journal_account_invalid"
  | "journal_tax_mismatch"
  | "journal_period_closed"
  | "journal_approval_invalid"
  | "journal_correction_invalid"
  | "journal_replacement_unreversed"

/** 一度に紐付ける証憑の上限。添付の確認は一度に10件までを扱う。 */
const MAX_ADDED_EVIDENCE = 10

/** 保存した版から、版ごとに導いた項目を除いて依頼の形に戻す。再送の比較に使う。 */
export function journalEntryCommandOf(snapshot: JournalEntrySnapshot): JournalEntryCommand {
  const entries = Object.entries(snapshot).filter(([key]) => !DERIVED_KEYS.includes(key))
  return journalEntryCommandSchema.parse(Object.fromEntries(entries))
}

/** 下書きの版を計上する申請の本文。下書きの版だけが申請に回せる。 */
export function journalEntryApprovalPayload(snapshot: JournalEntrySnapshot) {
  if (snapshot.status !== "draft") return null
  return journalApprovalPayload("post", snapshot, {
    entry_date: snapshot.entry_date,
    description: snapshot.description,
    total_minor: snapshot.total_minor,
    line_count: snapshot.lines.length,
    counterparty: snapshot.counterparty?.name ?? null,
    corrects: snapshot.corrects ? `${snapshot.corrects.kind}:${snapshot.corrects.entry_id}` : null,
  })
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function contentOf({
  expected_revision: _r,
  status: _s,
  change: _c,
  reason: _x,
  ...rest
}: JournalEntryCommand) {
  return rest
}

/** 下書きの訂正で足した証憑。前の版の証憑を外さずに、後ろへ足すだけにする。 */
function addedEvidence(previous: JournalEntryCommand | null, next: JournalEntryCommand) {
  const kept = previous?.evidence ?? []
  if (!same(next.evidence.slice(0, kept.length), kept)) return null
  const added = next.evidence.slice(kept.length)
  return added.length <= MAX_ADDED_EVIDENCE ? added : null
}

function allowsTransition(previous: JournalEntryCommand, next: JournalEntryCommand) {
  switch (next.change.type) {
    case "drafted":
      return false
    case "revised":
      return same(previous.source, next.source) && same(previous.corrects, next.corrects)
    case "posted":
    case "discarded":
      return same(contentOf(previous), contentOf(next))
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

/**
 * 仕訳の版。下書きは訂正でき、承認を受けた下書きの版だけを計上する。計上と取消の後は版を足さない。
 * 計上した仕訳の訂正は、取消の仕訳と新しい仕訳を、元の仕訳に結び付けて足す。
 */
export class JournalEntryEntity {
  private constructor(
    readonly snapshot: Readonly<JournalEntrySnapshot>,
    readonly addedEvidence: readonly JournalEvidence[],
    readonly checksCounterparty: boolean,
  ) {
    Object.freeze(this)
  }

  static change(
    previous: JournalEntrySnapshot | null,
    input: JournalEntryCommand,
    context: JournalEntryContext,
  ): JournalEntryEntity | JournalEntryFailure {
    const next = journalEntryCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "journal_entry_revision_conflict"
    if (previous && previous.status !== "draft") return "journal_entry_final"
    if (previous && previous.id !== next.id) return "invalid_journal_entry_transition"
    const prior = previous ? journalEntryCommandOf(previous) : null
    const allowed = prior ? allowsTransition(prior, next) : next.change.type === "drafted"
    const added = addedEvidence(prior, next)
    if (!allowed || added === null) return "invalid_journal_entry_transition"
    const drafting = next.change.type === "drafted" || next.change.type === "revised"
    if (next.change.type !== "discarded") {
      const failure =
        checkEntryAccounts(next, context.accounts) ?? checkEntryCorrection(next, context.original)
      if (failure) return failure
    }
    const parsed = drafting ? journalTaxResultSchema.nullable().safeParse(context.tax) : null
    if (parsed && !parsed.success) return "journal_tax_mismatch"
    const tax = parsed ? parsed.data : (previous?.tax_result ?? null)
    if (parsed && reconcileEntryTax(next, tax)) return "journal_tax_mismatch"
    if (next.change.type === "posted" && context.closed) return "journal_period_closed"
    const approval = JournalEntryEntity.approve(previous, next, context.approval)
    if (approval === "journal_approval_invalid") return approval
    const snapshot = journalEntrySnapshotSchema.parse({
      ...next,
      total_minor: Number(journalSides(next.lines).debit),
      prepared_by: drafting ? context.accountId : previous?.prepared_by,
      approval,
      tax_result: tax,
    })
    return new JournalEntryEntity(snapshot, added, drafting && next.counterparty !== null)
  }

  /** 計上の版では、直前の下書きの版を本文にした承認を確かめる。 */
  private static approve(
    previous: JournalEntrySnapshot | null,
    next: JournalEntryCommand,
    approval: ApprovedSubmission | null,
  ) {
    if (next.change.type !== "posted") return null
    const payload = previous && journalEntryApprovalPayload(previous)
    if (!payload || !approval?.matches(next.change.application_number, payload))
      return "journal_approval_invalid" as const
    return {
      application_number: next.change.application_number,
      entry_revision: payload.journal_record_revision,
    }
  }
}
