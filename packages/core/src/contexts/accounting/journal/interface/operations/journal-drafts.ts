import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import { JournalEntryReferenceAdapter } from "@open-base/core/accounting/journal/infrastructure/adapters/journal-entry-reference.adapter"
import { JournalEntryEntity } from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"
import { sameJson } from "@open-base/core/lib/utils"
import { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"

/**
 * 請求、経費、固定資産から仕訳の下書きを受ける公開操作。下書きは計上しない。計上は、仕訳の権限を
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
   * 一方だけが残ることはない。同じ冪等キーの再送は保存済みの版と空の文を返す。
   */
  async prepare(input: unknown, key: string) {
    const command = EntryChangeValue.draftFrom(input)

    return command instanceof ApplicationError ? command : this.statements(command, key)
  }

  /** 計上済みの元の仕訳があるときだけ、同じ明細を反転する下書きを作る。未計上の下書きは変更しない。 */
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

    return original
      ? this.statements(original.version.reversalDraft(input.id, input.source), key)
      : input.guardUnposted
        ? { statements: [this.entries.guardUnposted(input.reverses)] }
        : null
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
