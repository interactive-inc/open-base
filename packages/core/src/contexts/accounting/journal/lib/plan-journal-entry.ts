import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"
import type { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"
import type { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import { JournalEntryEntity } from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"
import type { JournalTaxResult } from "@open-base/core/accounting/journal/lib/journal-tax-rules"

type JournalEntryStore = Readonly<{
  journalEntryRepository: JournalEntryRepository
  journalAccountRepository: JournalAccountRepository
  journalPeriodRepository: JournalPeriodRepository
}>

/** 消費税の公開操作で計算した税額と、計算に使った登録情報の版を同じバッチで確かめる文。 */
export type JournalTaxCalculation<Effect extends object> =
  | Readonly<{ result: JournalTaxResult | null; guards: readonly Effect[] }>
  | ConflictError

export type JournalDraftChecks<Effect extends object> = Readonly<{
  accountId: string
  /** 下書きと訂正の版の税額。業務context同士は依存しないため、合成側が消費税の公開操作で計算する。 */
  tax: (entry: EntryChangeValue) => Promise<JournalTaxCalculation<Effect>>
  /** 取引先の版と証憑の添付を、版の追記と同じバッチで確かめる文。 */
  references: (entry: JournalEntryEntity) => Promise<readonly Effect[]>
}>

export type JournalEntryChecks<Effect extends object> = JournalDraftChecks<Effect> &
  Readonly<{
    /** 申請番号の承認を、下書きを記録した人と下書きの版を記録した時刻で確かめる。 */
    authorize: (
      number: number,
      author: string,
      submittedAt: string,
    ) => Promise<{ approval: ApprovedSubmission; guard: Effect }>
  }>

/**
 * 仕訳の版を一つ足す前の確認。再送なら保存済みの版を、そうでなければ検証した版と同じバッチで
 * 照合する文を返す。他のcontextから下書きを受けるときも、この確認を通す。
 */
export async function planJournalEntry<Effect extends object>(
  sources: JournalEntryStore & JournalEntryChecks<Effect>,
  command: EntryChangeValue,
  key: string,
) {
  const loaded = await sources.journalEntryRepository.load(command.id, key)
  const replay = loaded.replay
  const latest = loaded.latest
  const recordedAt = loaded.recordedAt
  if (replay) {
    return sameJson(JournalEntryEntity.commandOf(replay.snapshot), command)
      ? { replay: { id: command.id, revision: replay.revision } }
      : new ConflictError("idempotency_key_reused")
  }
  if ((latest ? latest.expected_revision + 1 : 0) !== command.expected_revision) {
    return new ConflictError("journal_entry_revision_conflict")
  }
  const type = command.change.type
  const drafting = type === "drafted" || type === "revised"
  const tax = drafting ? await sources.tax(command) : { result: null, guards: [] }
  if (tax instanceof ApplicationError) {
    return tax
  }
  const authorization =
    command.change.type === "posted" && latest && recordedAt
      ? await sources.authorize(command.change.application_number, latest.prepared_by, recordedAt)
      : null
  const discarding = type === "discarded"
  const accounts = discarding
    ? []
    : await sources.journalAccountRepository.findActiveByCodes(
        command.lines.map((line) => line.account_code),
      )
  const periods =
    type === "posted"
      ? await sources.journalPeriodRepository.findOverlapping(
          command.entry_date,
          command.entry_date,
        )
      : []
  const original =
    command.corrects && !discarding
      ? await sources.journalEntryRepository.findCorrectionTarget(command.corrects.entry_id)
      : null
  const entry = JournalEntryEntity.change(latest, command, {
    accountId: sources.accountId,
    approval: authorization?.approval ?? null,
    tax: tax.result,
    accounts,
    closed: periods.some((period) => period.status === "closed"),
    original,
  })
  if (entry instanceof ApplicationError) {
    return entry
  }
  const references = [
    ...(authorization ? [authorization.guard] : []),
    ...tax.guards,
    ...(await sources.references(entry)),
  ]
  return { entry, references }
}
