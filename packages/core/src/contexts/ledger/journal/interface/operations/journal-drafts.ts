import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { EntryChangeValue } from "@open-base/core/ledger/journal/domain/values/entry-change.value"
import { JournalEntryReferenceAdapter } from "@open-base/core/ledger/journal/infrastructure/adapters/journal-entry-reference.adapter"
import { JournalEntryEntity } from "@open-base/core/ledger/journal/domain/entities/journal-entry.entity"
import { JournalInputTaxAdapter } from "@open-base/core/ledger/journal/infrastructure/adapters/journal-input-tax.adapter"
import { sameJson } from "@open-base/core/lib/utils"
import { JournalPeriodRepository } from "@open-base/core/ledger/journal/infrastructure/repositories/journal-period.repository"
import { JournalEntryRepository } from "@open-base/core/ledger/journal/infrastructure/repositories/journal-entry.repository"

type InputTax = Omit<Parameters<JournalInputTaxAdapter["execute"]>[0], "entry"> | null

/**
 * 請求、月別売上、経費、固定資産から仕訳の下書きを受ける公開操作。下書きは計上しない。計上は、仕訳の権限を
 * 持つ主体が承認を受けた後に行う。同じ元の記録から取り消していない下書きを二つ作らない。
 */
export class JournalDrafts {
  private readonly entries: JournalEntryRepository

  constructor(private readonly c: Context) {
    this.entries = new JournalEntryRepository(c)
    Object.freeze(this)
  }

  private async plan(command: EntryChangeValue, key: string) {
    const loaded = await this.entries.load(command.id, key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { replay: { id: command.id, revision: loaded.replay.revision } }
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.latest) {
      return new ConflictError("journal_entry_revision_conflict")
    }

    const reference = await new JournalEntryReferenceAdapter(this.c).execute({ entry: command })

    if (reference instanceof ApplicationError) {
      return reference
    }

    if (command.source?.context === "revenue_month") {
      const categories = new Map(
        reference.accounts.map((account) => [account.version.code, account.version.category]),
      )

      const offset = categories.get(command.lines[0]!.account_code)

      if (
        (offset !== "asset" && offset !== "liability") ||
        categories.get(command.lines[1]!.account_code) !== "revenue"
      ) {
        return new ConflictError("journal_account_invalid")
      }
    }

    const entry = JournalEntryEntity.open(command, {
      accountId: this.c.var.revisions.access.accountId,
      tax: reference.tax,
      accounts: reference.accounts,
      original: reference.original,
    })

    return entry instanceof ApplicationError ? entry : { entry }
  }

  /**
   * 呼び出し側のバッチに並べる文を返す。元の記録の版の追記と同じバッチで実行すれば、どちらか
   * 一方だけが残ることはない。同じ冪等キーの再送は保存済みの版と空の文を返す。`inputTax` を渡すと、
   * 税込の仕入の下書きから控除できる消費税を仮払消費税の科目へ分ける。
   */
  async prepare(input: unknown, key: string, inputTax: InputTax = null) {
    const command = EntryChangeValue.draftFrom(input)

    if (command instanceof ApplicationError || inputTax === null) {
      return command instanceof ApplicationError ? command : this.statements(command, key)
    }

    const separated = await new JournalInputTaxAdapter(this.c).execute({
      entry: command,
      ...inputTax,
    })

    return separated instanceof ApplicationError ? separated : this.statements(separated, key)
  }

  /**
   * 元の記録の取消に合わせる。計上済みの仕訳があれば、同じ明細を反転する下書きを作る。まだ計上していない下書きは、もう
   * 計上できないので取り消す。
   */
  async prepareReversal(
    input: Readonly<{
      id: string
      guardUnposted?: boolean
      reverses: { context: string; record_id: string; revision: number | null }
      source: { context: string; record_id: string; revision: number }
    }>,
    key: string,
  ) {
    const original = await this.entries.findPostedSource(input.reverses)

    if (original) {
      const date = await this.reversalDate(original.version.entry_date)

      return this.statements(original.version.reversalDraft(input.id, input.source, date), key)
    }

    const draft = await this.entries.findDraftSource(input.reverses)
    const discarded = draft ? this.discard(draft, key) : null

    if (discarded instanceof ApplicationError) {
      return discarded
    }

    return {
      statements: [
        ...(input.guardUnposted ? [this.entries.guardUnposted(input.reverses)] : []),
        ...(discarded?.statements ?? []),
      ],
    }
  }

  /** 逆仕訳の日付。元の日付の期間を締めていれば、開いている会社の今日にする。 */
  private async reversalDate(original: string) {
    const periods = new JournalPeriodRepository(this.c)
    const today = this.c.var.revisions.access.today

    const isClosed = async (date: string) =>
      (await periods.findOverlapping(date, date)).some((period) => period.isClosed)

    return today !== undefined &&
      today > original &&
      (await isClosed(original)) &&
      !(await isClosed(today))
      ? today
      : original
  }

  private discard(draft: JournalEntryEntity, key: string) {
    const discarded = draft.change(draft.version.discardedDraft(draft.revision), {
      accountId: this.c.var.revisions.access.accountId,
      tax: null,
      original: null,
      accounts: [],
      closed: false,
      approval: null,
    })

    return discarded instanceof ApplicationError
      ? discarded
      : { statements: this.entries.statements(discarded, key, []) }
  }

  /** 元の月を開き直す。計上前なら下書きを破棄し、計上後なら承認用の逆仕訳を作る。 */
  async cancelLinked(
    input: Readonly<{
      entryId: string
      reverses: { context: string; record_id: string; revision: number }
      source: { context: string; record_id: string; revision: number }
    }>,
    key: string,
  ) {
    const loaded = await this.entries.load(input.entryId, key)

    if (!loaded.latest || !sameJson(loaded.latest.version.source, input.reverses)) {
      return new ConflictError("journal_source_changed")
    }

    if (loaded.latest.version.status === "posted") {
      return this.prepareReversal({ ...input, id: this.c.var.uuid() }, key)
    }

    if (loaded.latest.version.status === "discarded") {
      return null
    }

    return this.discard(loaded.latest, key)
  }

  /** 既に計上した仕訳の取消がまだ計上されていないか。 */
  async awaitsReversal(source: { context: string; record_id: string; revision: number }) {
    return Boolean(await this.entries.findPostedSource(source))
  }

  private async statements(command: EntryChangeValue, key: string) {
    const planned = await this.plan(command, key)

    if (planned instanceof ApplicationError) {
      return planned
    }

    if ("replay" in planned) {
      return { ...planned.replay, statements: [] }
    }

    return {
      id: planned.entry.id,
      revision: planned.entry.revision,
      statements: this.entries.statements(planned.entry, key, []),
    }
  }
}
