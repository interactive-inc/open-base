import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"
import type { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"
import type { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import type { CalculateJournalTax } from "@open-base/core/accounting/journal/interface/queries/calculate-journal-tax"
import {
  JournalEntryEntity,
  type JournalEntrySnapshot,
} from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"

type Modules = Readonly<{
  journalEntryRepository: JournalEntryRepository
  journalAccountRepository: JournalAccountRepository
  journalPeriodRepository: JournalPeriodRepository
  calculateJournalTax: CalculateJournalTax
}>

type Input = Readonly<{
  command: EntryChangeValue
  latest: JournalEntrySnapshot | null
  approval: ApprovedSubmission | null
  accountId: string
}>

/**
 * 税額、勘定科目、締めた期間、訂正する元の仕訳を読み、検証した仕訳の版を返す。
 * 他のcontextから下書きを受けるときも、この確認を通す。
 */
export async function planJournalEntry(
  modules: Modules,
  input: Input,
): Promise<JournalEntryEntity | ConflictError> {
  const command = input.command
  const type = command.change.type
  const drafting = type === "drafted" || type === "revised"
  const tax = drafting ? await modules.calculateJournalTax.execute({ entry: command }) : null
  if (tax instanceof ApplicationError) {
    return tax
  }
  const discarding = type === "discarded"
  const accounts = discarding
    ? []
    : await modules.journalAccountRepository.findActiveByCodes(
        command.lines.map((line) => line.account_code),
      )
  const periods =
    type === "posted"
      ? await modules.journalPeriodRepository.findOverlapping(
          command.entry_date,
          command.entry_date,
        )
      : []
  const original =
    command.corrects && !discarding
      ? await modules.journalEntryRepository.findCorrectionTarget(command.corrects.entry_id)
      : null
  return JournalEntryEntity.change(input.latest, command, {
    accountId: input.accountId,
    approval: input.approval,
    tax,
    accounts,
    closed: periods.some((period) => period.status === "closed"),
    original,
  })
}
