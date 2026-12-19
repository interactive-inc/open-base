import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  journalEntryCommandSchema,
  type JournalEntryCommand,
} from "@open-base/core/accounting/journal/domain/entry-command"
import {
  JournalEntryEntity,
  journalEntryCommandOf,
} from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"
import type { JournalTaxResult } from "@open-base/core/accounting/journal/domain/schemas/journal-tax.schema"
import type { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"
import type { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"
import type { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"

export type JournalEntryStore = Readonly<{
  entries: Pick<JournalEntryRepository, "load" | "findCorrectionTarget" | "save">
  accounts: Pick<JournalAccountRepository, "findActiveByCodes">
  periods: Pick<JournalPeriodRepository, "findOverlapping">
}>

/** 消費税の公開操作で計算した税額と、計算に使った登録情報の版を同じバッチで確かめる文。 */
export type JournalTaxPreparation =
  | Readonly<{ result: JournalTaxResult | null; guards: readonly D1PreparedStatement[] }>
  | "journal_tax_rounding_unset"
  | "journal_tax_invalid"

export type JournalEntryPreparation = Readonly<{
  accountId: string
  /** 申請番号の承認を、下書きを記録した人と下書きの版を記録した時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: D1PreparedStatement }>
  /** 下書きと訂正の版の税額。業務context同士は依存しないため、合成側が消費税の公開操作で計算する。 */
  tax: (entry: JournalEntryCommand) => Promise<JournalTaxPreparation>
  /** 取引先の版と証憑の添付を、版の追記と同じバッチで確かめる文。 */
  references: (entry: JournalEntryEntity) => Promise<readonly D1PreparedStatement[]>
}>

/**
 * 仕訳の版を一つ足す前の確認。再送なら保存済みの版を、そうでなければ検証した版と同じバッチで
 * 照合する文を返す。他のcontextから下書きを受けるときも、この確認を通す。
 */
export async function planJournalEntry(
  store: JournalEntryStore,
  input: JournalEntryCommand,
  key: string,
  prepare: JournalEntryPreparation,
) {
  const command = journalEntryCommandSchema.parse(input)
  const { replay, latest, recordedAt } = await store.entries.load(command.id, key)
  if (replay)
    return JSON.stringify(journalEntryCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { replay: { id: command.id, revision: replay.revision } }
      : ("idempotency_key_reused" as const)
  if ((latest ? latest.expected_revision + 1 : 0) !== command.expected_revision)
    return "journal_entry_revision_conflict" as const
  const { type } = command.change
  const drafting = type === "drafted" || type === "revised"
  const tax = drafting ? await prepare.tax(command) : { result: null, guards: [] }
  if (typeof tax === "string") return tax
  const authorization =
    command.change.type === "posted" && latest && recordedAt
      ? await prepare.authorize(command.change.application_number, latest.prepared_by, recordedAt)
      : null
  const discarding = type === "discarded"
  const accounts = discarding
    ? []
    : await store.accounts.findActiveByCodes(command.lines.map((line) => line.account_code))
  const periods =
    type === "posted"
      ? await store.periods.findOverlapping(command.entry_date, command.entry_date)
      : []
  const original =
    command.corrects && !discarding
      ? await store.entries.findCorrectionTarget(command.corrects.entry_id)
      : null
  const entry = JournalEntryEntity.change(latest, command, {
    accountId: prepare.accountId,
    approval: authorization?.approval ?? null,
    tax: tax.result,
    accounts,
    closed: periods.some((period) => period.status === "closed"),
    original,
  })
  if (typeof entry === "string") return entry
  const references = [
    ...(authorization ? [authorization.guard] : []),
    ...tax.guards,
    ...(await prepare.references(entry)),
  ]
  return { entry, references }
}

/** 仕訳の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。 */
export async function saveJournalEntry(
  store: JournalEntryStore,
  input: JournalEntryCommand,
  key: string,
  prepare: JournalEntryPreparation,
) {
  const plan = await planJournalEntry(store, input, key, prepare)
  if (typeof plan === "string") return plan
  if ("replay" in plan) return plan.replay
  return store.entries.save(plan.entry, key, plan.references)
}
