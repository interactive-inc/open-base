import { ApplicationError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"
import type { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"
import type { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import {
  planJournalEntry,
  type JournalEntryChecks,
} from "@open-base/core/accounting/journal/lib/plan-journal-entry"

type Deps = Readonly<{
  journalEntryRepository: JournalEntryRepository
  journalPeriodRepository: JournalPeriodRepository
  journalAccountRepository: JournalAccountRepository
}> &
  JournalEntryChecks<WriteEffect>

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
    const plan = await planJournalEntry(this.deps, omitKeys(props, ["key"]), props.key)

    if (plan instanceof ApplicationError) {
      return plan
    }

    if ("replay" in plan) {
      return plan.replay
    }

    return this.deps.journalEntryRepository.save(plan.entry, props.key, plan.references)
  }
}
