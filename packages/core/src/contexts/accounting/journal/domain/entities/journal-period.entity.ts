import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { PeriodChangeValue } from "@open-base/core/accounting/journal/domain/values/period-change.value"
import { journalApprovalRules } from "@open-base/core/accounting/journal/lib/journal-approval-rules"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"
import {
  type JournalPeriodRange,
  journalPeriodRules,
} from "@open-base/core/accounting/journal/lib/journal-period-rules"

const derivedSchema = z.strictObject({
  period_key: z.string().min(1).max(40),
  starts_on: z.iso.date(),
  ends_on: z.iso.date(),
  month_count: z.number().int().min(1).max(12),
  requested_by: z.uuid(),
  approval: z
    .strictObject({
      application_number: journalFieldRules.applicationNumberSchema,
      period_revision: z.number().int().min(1),
      action: z.enum(["close", "reopen"]),
    })
    .nullable(),
})
type Derived = z.infer<typeof derivedSchema>
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const journalPeriodSnapshotSchema = PeriodChangeValue.fieldsSchema
  .extend(derivedSchema.shape)
  .refine(PeriodChangeValue.isConsistent, "inconsistent journal period")
export type JournalPeriodSnapshot = PeriodChangeValue & Derived

function allowsTransition(previous: JournalPeriodSnapshot, next: PeriodChangeValue) {
  if (!sameJson(previous.period, next.period)) {
    return false
  }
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
  next: PeriodChangeValue,
  range: JournalPeriodRange,
  others: readonly JournalPeriodSnapshot[],
  first: boolean,
): ConflictError | null {
  const taken = others.some(
    (other) =>
      other.period_key === range.period_key ||
      (other.period.type === "year" && next.period.type === "year" && overlaps(other, range)),
  )
  if (first && taken) {
    return new ConflictError("journal_period_taken")
  }
  const closing = next.change.type === "close_requested" || next.change.type === "closed"
  if (next.period.type === "year" && closing) {
    const months = others.filter(
      (other) => other.period.type === "month" && other.status === "closed" && covers(range, other),
    )
    if (months.length !== range.month_count) {
      return new ConflictError("journal_period_months_open")
    }
  }
  const reopening = next.change.type === "reopen_requested" || next.change.type === "reopened"
  if (next.period.type === "month" && reopening) {
    const year = others.some(
      (other) => other.period.type === "year" && other.status === "closed" && covers(other, range),
    )
    if (year) {
      return new ConflictError("journal_period_year_closed")
    }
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

type Props = Readonly<{
  id: string
  expectedRevision: number
  period: { type: "month"; month: string } | { type: "year"; starts_on: string; ends_on: string }
  status: "open" | "closed"
  pending: "close" | "reopen" | null
  change:
    | { type: "close_requested" }
    | { type: "closed"; application_number: number }
    | { type: "reopen_requested" }
    | { type: "reopened"; application_number: number }
    | { type: "withdrawn" }
  reason: string
  periodKey: string
  startsOn: string
  endsOn: string
  monthCount: number
  requestedBy: string
  approval: {
    application_number: number
    period_revision: number
    action: "close" | "reopen"
  } | null
}>

/**
 * 月か年度の締めの版。締めと解除は申請の版を承認に回し、承認を受けた後に確定の版を足す。
 * 締めた期間には仕訳を計上できず、データベースも計上の版を拒否する。
 */
export class JournalPeriodEntity {
  readonly id
  readonly expectedRevision
  readonly period
  readonly status
  readonly pending
  readonly change
  readonly reason
  readonly periodKey
  readonly startsOn
  readonly endsOn
  readonly monthCount
  readonly requestedBy
  readonly approval

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.period = props.period
    this.status = props.status
    this.pending = props.pending
    this.change = props.change
    this.reason = props.reason
    this.periodKey = props.periodKey
    this.startsOn = props.startsOn
    this.endsOn = props.endsOn
    this.monthCount = props.monthCount
    this.requestedBy = props.requestedBy
    this.approval = props.approval
    Object.freeze(this)
  }

  /** 現在の状態から履歴に残す業務項目だけを取り出す。 */
  toSnapshot() {
    return {
      id: this.id,
      expected_revision: this.expectedRevision,
      period: this.period,
      status: this.status,
      pending: this.pending,
      change: this.change,
      reason: this.reason,
      period_key: this.periodKey,
      starts_on: this.startsOn,
      ends_on: this.endsOn,
      month_count: this.monthCount,
      requested_by: this.requestedBy,
      approval: this.approval,
    }
  }

  static commandOf(snapshot: JournalPeriodSnapshot): Readonly<PeriodChangeValue> {
    const entries = Object.entries(snapshot).filter((entry) => !DERIVED_KEYS.includes(entry[0]))

    return PeriodChangeValue.schema.parse(Object.fromEntries(entries))
  }

  /** 申請中の版を承認に回す本文。 */
  static approvalPayloadOf(snapshot: JournalPeriodSnapshot) {
    if (snapshot.pending === null) {
      return null
    }

    return journalApprovalRules.payload(snapshot.pending, snapshot, {
      period_key: snapshot.period_key,
      starts_on: snapshot.starts_on,
      ends_on: snapshot.ends_on,
    })
  }

  static change(
    previous: JournalPeriodSnapshot | null,
    input: PeriodChangeValue,
    context: JournalPeriodContext,
  ): JournalPeriodEntity | ConflictError {
    const next = new PeriodChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("journal_period_revision_conflict")
    }

    if (previous && previous.id !== next.id) {
      return new ConflictError("invalid_journal_period_transition")
    }

    const allowed = previous
      ? allowsTransition(previous, next)
      : next.change.type === "close_requested"

    const range = journalPeriodRules.range(next.period)

    if (!allowed || !range) {
      return new ConflictError("invalid_journal_period_transition")
    }

    const others = context.others.filter((other) => other.id !== next.id)
    const failure = checkNeighbors(next, range, others, previous === null)

    if (failure) {
      return failure
    }

    const approval = JournalPeriodEntity.approve(previous, next, context.approval)

    if (approval instanceof ApplicationError) {
      return approval
    }

    const requesting =
      next.change.type === "close_requested" || next.change.type === "reopen_requested"

    const fields: Readonly<JournalPeriodSnapshot> = journalPeriodSnapshotSchema.parse({
      id: next.id,
      expected_revision: next.expected_revision,
      period: next.period,
      status: next.status,
      pending: next.pending,
      change: next.change,
      reason: next.reason,
      ...range,
      requested_by: requesting ? context.accountId : previous?.requested_by,
      approval,
    })

    return new JournalPeriodEntity({
      id: fields.id,
      expectedRevision: fields.expected_revision,
      period: fields.period,
      status: fields.status,
      pending: fields.pending,
      change: fields.change,
      reason: fields.reason,
      periodKey: fields.period_key,
      startsOn: fields.starts_on,
      endsOn: fields.ends_on,
      monthCount: fields.month_count,
      requestedBy: fields.requested_by,
      approval: fields.approval,
    })
  }

  /** 確定の版では直前の申請の版を本文にした承認を確かめ、それ以外は前の承認を残す。 */
  private static approve(
    previous: JournalPeriodSnapshot | null,
    next: PeriodChangeValue,
    approval: ApprovedSubmission | null,
  ) {
    if (next.change.type !== "closed" && next.change.type !== "reopened") {
      return previous?.approval ?? null
    }

    const payload = previous && JournalPeriodEntity.approvalPayloadOf(previous)

    if (!payload || !approval?.matches(next.change.application_number, payload)) {
      return new ConflictError("journal_approval_invalid")
    }

    return {
      application_number: next.change.application_number,
      period_revision: payload.journal_record_revision,
      action: payload.journal_action === "reopen" ? ("reopen" as const) : ("close" as const),
    }
  }
}
