import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { JournalPeriodEntity } from "@open-base/core/accounting/journal/domain/entities/journal-period.entity"
import { journalPeriodRules } from "@open-base/core/accounting/journal/lib/journal-period-rules"

type Deps = Readonly<{
  journalPeriodRepository: JournalPeriodRepository

  accountId: string
  /** 申請番号の承認を、申請した人と申請の版を記録した時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: WriteEffect }>
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  period: { type: "month"; month: string } | { type: "year"; starts_on: string; ends_on: string }
  status: "closed" | "open"
  pending: "close" | "reopen" | null
  change:
    | { type: "close_requested" }
    | { type: "closed"; application_number: number }
    | { type: "reopen_requested" }
    | { type: "reopened"; application_number: number }
    | { type: "withdrawn" }
  reason: string
  key: string
}>

/**
 * 締めの版を一つ足す。締めと解除の確定は、直前の申請の版に結び付いた承認を合成側で確かめ、
 * 同じバッチで照合する。年度と月の関係はデータベースも同じ規則で拒否する。
 */
export class RecordJournalPeriod {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.journalPeriodRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt
    if (replay)
      return sameJson(JournalPeriodEntity.commandOf(replay.snapshot), omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision)
      return new ConflictError("journal_period_revision_conflict")
    const range = journalPeriodRules.range(props.period)
    if (!range) return new ConflictError("invalid_journal_period_transition")
    const confirming = props.change.type === "closed" || props.change.type === "reopened"
    const authorization =
      confirming && "application_number" in props.change && latest && recordedAt
        ? await this.deps.authorize(
            props.change.application_number,
            latest.requested_by,
            recordedAt,
          )
        : null
    const others = await this.deps.journalPeriodRepository.findOverlapping(
      range.starts_on,
      range.ends_on,
    )
    const period = JournalPeriodEntity.change(latest, omitKeys(props, ["key"]), {
      accountId: this.deps.accountId,
      approval: authorization?.approval ?? null,
      others,
    })
    if (period instanceof ApplicationError) return period
    return this.deps.journalPeriodRepository.save(
      period,
      props.key,
      authorization ? [authorization.guard] : [],
    )
  }
}
