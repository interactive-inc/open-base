import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"
import type { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"
import type { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CalculateJournalTax } from "@open-base/core/accounting/journal/interface/queries/calculate-journal-tax"
import type { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { JournalEntryEntity } from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"
import { PlanJournalEntry } from "@open-base/core/accounting/journal/interface/queries/plan-journal-entry"
import type { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"

type Deps = Readonly<{
  journalEntryRepository: JournalEntryRepository
  journalPeriodRepository: JournalPeriodRepository
  journalAccountRepository: JournalAccountRepository
  approval: VerifyApprovedSubmission
  calculateJournalTax: CalculateJournalTax
  isCustomerVersionCurrent: IsCustomerVersionCurrent
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  entry_date: string
  description: string
  counterparty: { id: string; revision: number; name: string } | null
  lines: {
    side: "debit" | "credit"
    account_code: string
    sub_account_code: string | null
    amount_minor: number
    role: "tax" | "amount"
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
  status: "draft" | "discarded" | "posted"
  change:
    | { type: "drafted" }
    | { type: "revised" }
    | { type: "posted"; application_number: number }
    | { type: "discarded" }
  reason: string
  key: string
  accountId: string
  procedure: string | undefined
  at: Date
}>

/** 仕訳の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。 */
export class RecordJournalEntry {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, ["key", "accountId", "procedure", "at"])
    const loaded = await this.deps.journalEntryRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(JournalEntryEntity.commandOf(replay.snapshot), command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("journal_entry_revision_conflict")
    }

    const authorization =
      props.change.type === "posted" && latest && recordedAt
        ? await this.deps.approval.execute({
            number: props.change.application_number,
            author: latest.prepared_by,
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

    const entry = await new PlanJournalEntry(this.deps).execute({
      command,
      latest,
      approval: authorization?.approval ?? null,
      accountId: props.accountId,
    })

    if (entry instanceof ApplicationError) {
      return entry
    }

    if (entry.checksCounterparty && entry.counterparty) {
      const isCounterpartyCurrent = await this.deps.isCustomerVersionCurrent.execute({
        id: entry.counterparty.id,
        revision: entry.counterparty.revision,
        name: entry.counterparty.name,
      })

      if (!isCounterpartyCurrent) {
        return new ConflictError("journal_counterparty_outdated")
      }
    }

    return this.deps.journalEntryRepository.save(entry, props.key)
  }
}
