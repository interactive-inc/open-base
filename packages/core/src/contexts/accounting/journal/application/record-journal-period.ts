import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { JournalPeriodEntity } from "@open-base/core/accounting/journal/domain/entities/journal-period.entity"
import { journalPeriodRules } from "@open-base/core/accounting/journal/lib/journal-period-rules"

type Deps = Readonly<{
  journalPeriodRepository: JournalPeriodRepository
  approval: VerifyApprovedSubmission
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
  accountId: string
  procedure: string | undefined
  at: Date
}>

/**
 * 締めの版を一つ足す。締めと解除の確定は、直前の申請の版に結び付いた承認を確かめる。
 * 年度と月の関係はデータベースも同じ規則で拒否する。
 */
export class RecordJournalPeriod {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, ["key", "accountId", "procedure", "at"])
    const loaded = await this.deps.journalPeriodRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(JournalPeriodEntity.commandOf(replay.snapshot), command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("journal_period_revision_conflict")
    }

    const range = journalPeriodRules.range(props.period)

    if (!range) {
      return new ConflictError("invalid_journal_period_transition")
    }

    const confirming = props.change.type === "closed" || props.change.type === "reopened"

    const authorization =
      confirming && "application_number" in props.change && latest && recordedAt
        ? await this.deps.approval.execute({
            number: props.change.application_number,
            author: latest.requested_by,
            submittedAt: recordedAt,
            procedure: props.procedure,
            accountId: props.accountId,
            at: props.at,
          })
        : null

    if (authorization instanceof UnavailableError) {
      return new UnavailableError("journal_approval_unavailable", undefined, {
        cause: authorization,
      })
    }

    if (authorization instanceof ApplicationError) {
      return new ConflictError("journal_approval_invalid", undefined, { cause: authorization })
    }

    const others = await this.deps.journalPeriodRepository.findOverlapping(
      range.starts_on,
      range.ends_on,
    )

    const period = JournalPeriodEntity.change(latest, command, {
      accountId: props.accountId,
      approval: authorization?.approval ?? null,
      others,
    })

    if (period instanceof ApplicationError) {
      return period
    }

    return this.deps.journalPeriodRepository.save(period, props.key)
  }
}
