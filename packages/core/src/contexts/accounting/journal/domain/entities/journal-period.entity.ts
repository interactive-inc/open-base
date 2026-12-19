import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  isConsistentJournalPeriod,
  journalPeriodCommandSchema,
  journalPeriodFieldsSchema,
  type JournalPeriodCommand,
} from "@open-base/core/accounting/journal/domain/period-command"
import { journalApprovalPayload } from "@open-base/core/accounting/journal/domain/journal-approval"
import { journalApplicationNumberSchema } from "@open-base/core/accounting/journal/domain/schemas/journal-field.schema"
import {
  journalPeriodRange,
  type JournalPeriodRange,
} from "@open-base/core/accounting/journal/domain/values/journal-period.value"

const derivedSchema = z.strictObject({
  period_key: z.string().min(1).max(40),
  starts_on: z.iso.date(),
  ends_on: z.iso.date(),
  month_count: z.number().int().min(1).max(12),
  requested_by: z.uuid(),
  approval: z
    .strictObject({
      application_number: journalApplicationNumberSchema,
      period_revision: z.number().int().min(1),
      action: z.enum(["close", "reopen"]),
    })
    .nullable(),
})
type Derived = z.infer<typeof derivedSchema>
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const journalPeriodSnapshotSchema = journalPeriodFieldsSchema
  .extend(derivedSchema.shape)
  .refine(isConsistentJournalPeriod, "inconsistent journal period")
export type JournalPeriodSnapshot = JournalPeriodCommand & Derived

export type JournalPeriodFailure =
  | "journal_period_revision_conflict"
  | "invalid_journal_period_transition"
  | "journal_period_taken"
  | "journal_period_months_open"
  | "journal_period_year_closed"
  | "journal_approval_invalid"

export function journalPeriodCommandOf(snapshot: JournalPeriodSnapshot): JournalPeriodCommand {
  const entries = Object.entries(snapshot).filter(([key]) => !DERIVED_KEYS.includes(key))
  return journalPeriodCommandSchema.parse(Object.fromEntries(entries))
}

/** 申請中の版を承認に回す本文。 */
export function journalPeriodApprovalPayload(snapshot: JournalPeriodSnapshot) {
  if (snapshot.pending === null) return null
  return journalApprovalPayload(snapshot.pending, snapshot, {
    period_key: snapshot.period_key,
    starts_on: snapshot.starts_on,
    ends_on: snapshot.ends_on,
  })
}

function allowsTransition(previous: JournalPeriodSnapshot, next: JournalPeriodCommand) {
  if (JSON.stringify(previous.period) !== JSON.stringify(next.period)) return false
  switch (next.change.type) {
    case "close_requested":
      return previous.pending === null && previous.status === "open"
    case "closed":
      return previous.pending === "close"
    case "reopen_requested":
      return previous.pending === null && previous.status === "closed"
    case "reopened":
      return previous.pending === "reopen"
    case "withdrawn":
      return previous.pending !== null && previous.status === next.status
  }
}

const overlaps = (a: JournalPeriodRange, b: JournalPeriodRange) =>
  a.starts_on <= b.ends_on && b.starts_on <= a.ends_on
const covers = (outer: JournalPeriodRange, inner: JournalPeriodRange) =>
  outer.starts_on <= inner.starts_on && inner.ends_on <= outer.ends_on

/** 同じ範囲にかかる他の期間で守る規則。年度は月を全て締めてから締め、締めた年度の月は解除しない。 */
function checkNeighbors(
  next: JournalPeriodCommand,
  range: JournalPeriodRange,
  others: readonly JournalPeriodSnapshot[],
  first: boolean,
): JournalPeriodFailure | null {
  const taken = others.some(
    (other) =>
      other.period_key === range.period_key ||
      (other.period.type === "year" && next.period.type === "year" && overlaps(other, range)),
  )
  if (first && taken) return "journal_period_taken"
  const closing = next.change.type === "close_requested" || next.change.type === "closed"
  if (next.period.type === "year" && closing) {
    const months = others.filter(
      (other) => other.period.type === "month" && other.status === "closed" && covers(range, other),
    )
    if (months.length !== range.month_count) return "journal_period_months_open"
  }
  const reopening = next.change.type === "reopen_requested" || next.change.type === "reopened"
  if (next.period.type === "month" && reopening) {
    const year = others.some(
      (other) => other.period.type === "year" && other.status === "closed" && covers(other, range),
    )
    if (year) return "journal_period_year_closed"
  }
  return null
}

export type JournalPeriodContext = Readonly<{
  accountId: string
  /** 締めと解除の確定の版で、直前の申請の版を本文にした承認。 */
  approval: ApprovedSubmission | null
  /** 範囲が重なる他の期間の最新の版。 */
  others: readonly JournalPeriodSnapshot[]
}>

/**
 * 月か年度の締めの版。締めと解除は申請の版を承認に回し、承認を受けた後に確定の版を足す。
 * 締めた期間には仕訳を計上できず、データベースも計上の版を拒否する。
 */
export class JournalPeriodEntity {
  private constructor(readonly snapshot: Readonly<JournalPeriodSnapshot>) {
    Object.freeze(this)
  }

  static change(
    previous: JournalPeriodSnapshot | null,
    input: JournalPeriodCommand,
    context: JournalPeriodContext,
  ): JournalPeriodEntity | JournalPeriodFailure {
    const next = journalPeriodCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "journal_period_revision_conflict"
    if (previous && previous.id !== next.id) return "invalid_journal_period_transition"
    const allowed = previous
      ? allowsTransition(previous, next)
      : next.change.type === "close_requested"
    const range = journalPeriodRange(next.period)
    if (!allowed || !range) return "invalid_journal_period_transition"
    const others = context.others.filter((other) => other.id !== next.id)
    const failure = checkNeighbors(next, range, others, previous === null)
    if (failure) return failure
    const approval = JournalPeriodEntity.approve(previous, next, context.approval)
    if (approval === "journal_approval_invalid") return approval
    const requesting =
      next.change.type === "close_requested" || next.change.type === "reopen_requested"
    return new JournalPeriodEntity(
      journalPeriodSnapshotSchema.parse({
        ...next,
        ...range,
        requested_by: requesting ? context.accountId : previous?.requested_by,
        approval,
      }),
    )
  }

  /** 確定の版では直前の申請の版を本文にした承認を確かめ、それ以外は前の承認を残す。 */
  private static approve(
    previous: JournalPeriodSnapshot | null,
    next: JournalPeriodCommand,
    approval: ApprovedSubmission | null,
  ) {
    if (next.change.type !== "closed" && next.change.type !== "reopened")
      return previous?.approval ?? null
    const payload = previous && journalPeriodApprovalPayload(previous)
    if (!payload || !approval?.matches(next.change.application_number, payload))
      return "journal_approval_invalid" as const
    return {
      application_number: next.change.application_number,
      period_revision: payload.journal_record_revision,
      action: payload.journal_action === "reopen" ? ("reopen" as const) : ("close" as const),
    }
  }
}
