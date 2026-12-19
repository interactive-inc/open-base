import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  journalPeriodCommandSchema,
  type JournalPeriodCommand,
} from "@open-base/core/accounting/journal/domain/period-command"
import {
  JournalPeriodEntity,
  journalPeriodCommandOf,
} from "@open-base/core/accounting/journal/domain/entities/journal-period.entity"
import { journalPeriodRange } from "@open-base/core/accounting/journal/domain/values/journal-period.value"
import type { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"

type Repository = Pick<JournalPeriodRepository, "load" | "findOverlapping" | "save">

export type JournalPeriodPreparation = Readonly<{
  accountId: string
  /** 申請番号の承認を、申請した人と申請の版を記録した時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: D1PreparedStatement }>
}>

/**
 * 締めの版を一つ足す。締めと解除の確定は、直前の申請の版に結び付いた承認を合成側で確かめ、
 * 同じバッチで照合する。年度と月の関係はデータベースも同じ規則で拒否する。
 */
export async function saveJournalPeriod(
  repository: Repository,
  input: JournalPeriodCommand,
  key: string,
  prepare: JournalPeriodPreparation,
) {
  const command = journalPeriodCommandSchema.parse(input)
  const { replay, latest, recordedAt } = await repository.load(command.id, key)
  if (replay)
    return JSON.stringify(journalPeriodCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((latest ? latest.expected_revision + 1 : 0) !== command.expected_revision)
    return "journal_period_revision_conflict"
  const range = journalPeriodRange(command.period)
  if (!range) return "invalid_journal_period_transition"
  const confirming = command.change.type === "closed" || command.change.type === "reopened"
  const authorization =
    confirming && "application_number" in command.change && latest && recordedAt
      ? await prepare.authorize(command.change.application_number, latest.requested_by, recordedAt)
      : null
  const others = await repository.findOverlapping(range.starts_on, range.ends_on)
  const period = JournalPeriodEntity.change(latest, command, {
    accountId: prepare.accountId,
    approval: authorization?.approval ?? null,
    others,
  })
  if (typeof period === "string") return period
  return repository.save(period, key, authorization ? [authorization.guard] : [])
}
