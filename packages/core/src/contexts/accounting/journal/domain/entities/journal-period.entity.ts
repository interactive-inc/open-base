import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { PeriodChangeValue } from "@open-base/core/accounting/journal/domain/values/period-change.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: PeriodChangeValue
  /** 最後の申請の版を記録した人のアカウント。確定の承認は、この人以外の判断を求める。 */
  requestedBy: string
  /** 最後に確定した締めか解除の承認。 */
  approval: Readonly<{
    application_number: number
    period_revision: number
    action: "close" | "reopen"
  }> | null
}>

/**
 * 月か年度の締めの版。締めと解除は申請の版を承認に回し、承認を受けた後に確定の版を足す。
 * 締めた期間には仕訳を計上できず、データベースも計上の版を拒否する。
 */
export class JournalPeriodEntity {
  readonly version
  readonly requestedBy
  readonly approval

  constructor(props: Props) {
    this.version = props.version
    this.requestedBy = props.requestedBy
    this.approval = props.approval
    Object.freeze(this)
  }

  /** 最初の版。同じ期間か、重なる年度があれば作れない。 */
  static open(
    command: PeriodChangeValue,
    context: Readonly<{ accountId: string; others: readonly JournalPeriodEntity[] }>,
  ) {
    if (command.expected_revision !== 0) {
      return new ConflictError("journal_period_revision_conflict")
    }

    if (command.change.type !== "close_requested") {
      return new ConflictError("invalid_journal_period_transition")
    }

    if (context.others.some((other) => other.occupies(command))) {
      return new ConflictError("journal_period_taken")
    }

    const failure = JournalPeriodEntity.checkNeighbors(command, context.others)

    if (failure) {
      return failure
    }

    return new JournalPeriodEntity({
      version: command,
      requestedBy: context.accountId,
      approval: null,
    })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.expected_revision + 1
  }

  /** 仕訳を計上できない期間か。締めの申請中はまだ計上でき、解除の申請中はまだ計上できない。 */
  get isClosed() {
    return this.version.status === "closed"
  }

  /**
   * 申請中の版を承認に回す本文。申請中でなければ無い。版は追記だけで変えないため、記録の識別子と版で承認する
   * 内容が一つに決まる。仕訳の計上と同じ手続きで判断し、`journal_action` で区別する。
   */
  get approvalPayload() {
    if (this.version.pending === null) {
      return null
    }

    return {
      journal_action: this.version.pending,
      journal_record_id: this.id,
      journal_record_revision: this.revision,
      journal_terms: JSON.stringify({
        period_key: this.version.range.period_key,
        starts_on: this.version.range.starts_on,
        ends_on: this.version.range.ends_on,
      }),
    }
  }

  /** 次の版。確定の版では、直前の申請の版を本文にした承認を確かめる。 */
  change(
    command: PeriodChangeValue,
    context: Readonly<{
      accountId: string
      /** 締めと解除の確定の版で、直前の申請の版を本文にした承認。 */
      approval: ApprovedSubmission | null
      /** 範囲が重なる期間の最新の版。 */
      others: readonly JournalPeriodEntity[]
    }>,
  ) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("journal_period_revision_conflict")
    }

    if (command.id !== this.id || !this.allows(command)) {
      return new ConflictError("invalid_journal_period_transition")
    }

    const failure = JournalPeriodEntity.checkNeighbors(command, context.others)

    if (failure) {
      return failure
    }

    const approval = this.approve(command, context.approval)

    if (approval instanceof ApplicationError) {
      return approval
    }

    return new JournalPeriodEntity({
      version: command,
      requestedBy: command.isRequest ? context.accountId : this.requestedBy,
      approval,
    })
  }

  /** 送られた最初の版と同じ期間か、年度どうしで重なるか。 */
  private occupies(command: PeriodChangeValue) {
    return (
      this.id !== command.id &&
      (this.version.range.period_key === command.range.period_key ||
        (this.version.period.type === "year" &&
          command.period.type === "year" &&
          this.version.range.overlaps(command.range)))
    )
  }

  /** 同じ範囲にかかる他の期間で守る規則。年度は月を全て締めてから締め、締めた年度の月は解除しない。 */
  private static checkNeighbors(
    command: PeriodChangeValue,
    others: readonly JournalPeriodEntity[],
  ) {
    const closed = others.filter((other) => other.id !== command.id && other.isClosed)
    const closing = command.change.type === "close_requested" || command.change.type === "closed"

    if (command.period.type === "year" && closing) {
      const months = closed.filter(
        (other) =>
          other.version.period.type === "month" && command.range.covers(other.version.range),
      )

      if (months.length !== command.range.month_count) {
        return new ConflictError("journal_period_months_open")
      }
    }

    const reopening =
      command.change.type === "reopen_requested" || command.change.type === "reopened"

    if (command.period.type === "month" && reopening) {
      const inClosedYear = closed.some(
        (other) =>
          other.version.period.type === "year" && other.version.range.covers(command.range),
      )

      if (inClosedYear) {
        return new ConflictError("journal_period_year_closed")
      }
    }

    return null
  }

  private allows(command: PeriodChangeValue) {
    if (!command.hasSamePeriod(this.version)) {
      return false
    }

    switch (command.change.type) {
      case "close_requested":
        return this.version.pending === null && !this.isClosed
      case "closed":
        return this.version.pending === "close"
      case "reopen_requested":
        return this.version.pending === null && this.isClosed
      case "reopened":
        return this.version.pending === "reopen"
      case "withdrawn":
        return this.version.pending !== null && this.version.status === command.status
    }
  }

  /** 確定の版では直前の申請の版を本文にした承認を確かめ、それ以外は前の承認を残す。 */
  private approve(command: PeriodChangeValue, approval: ApprovedSubmission | null) {
    if (command.change.type !== "closed" && command.change.type !== "reopened") {
      return this.approval
    }

    const payload = this.approvalPayload

    if (!payload || !approval?.matches(command.change.application_number, payload)) {
      return new ConflictError("journal_approval_invalid")
    }

    return {
      application_number: command.change.application_number,
      period_revision: this.revision,
      action: payload.journal_action,
    }
  }
}
