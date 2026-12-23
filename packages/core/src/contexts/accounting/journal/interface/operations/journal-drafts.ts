import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { z } from "zod"
import { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import { JournalEntryReferenceAdapter } from "@open-base/core/accounting/journal/infrastructure/adapters/journal-entry-reference.adapter"
import { JournalEntryEntity } from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"
import { sameJson } from "@open-base/core/lib/utils"
import { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"

/**
 * 他のcontextの記録から起こす仕訳の下書き。元の記録（請求書、経費、固定資産の償却など）を
 * `source` に必ず持ち、最初の版として下書きにする。取消の仕訳と新しい仕訳はここから作らない。
 */
const journalDraftSchema = EntryChangeValue.fieldsSchema
  .extend({
    expected_revision: z.literal(0),
    source: EntryChangeValue.sourceSchema,
    corrects: z.null(),
    status: z.literal("draft"),
    change: z.strictObject({ type: z.literal("drafted") }),
  })
  .refine(EntryChangeValue.isBalanced, "journal_entry_unbalanced")
  .refine(EntryChangeValue.isConsistent, "inconsistent journal entry")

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

  private async plan(input: unknown, key: string) {
    const parsed = journalDraftSchema.safeParse(input)

    if (!parsed.success) {
      return new ConflictError("journal_draft_invalid")
    }

    const command = parsed.data
    const loaded = await this.entries.load(command.id, key)
    const replay = loaded.replay

    if (replay) {
      return sameJson(JournalEntryEntity.commandOf(replay.snapshot), command)
        ? { replay: { id: command.id, revision: replay.revision } }
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.latest) {
      return new ConflictError("journal_entry_revision_conflict")
    }

    const reference = await new JournalEntryReferenceAdapter(this.c).execute({ entry: command })

    if (reference instanceof ApplicationError) {
      return reference
    }

    const entry = JournalEntryEntity.change(null, command, {
      accountId: this.c.var.revisions.access.accountId,
      approval: null,
      tax: reference.tax,
      accounts: reference.accounts,
      closed: reference.closed,
      original: reference.original,
    })

    return entry instanceof ApplicationError ? entry : { entry }
  }

  /**
   * 呼び出し側のバッチに並べる文を返す。元の記録の版の追記と同じバッチで実行すれば、どちらか
   * 一方だけが残ることはない。同じ冪等キーの再送は保存済みの版と空の文を返す。
   */
  async prepare(input: unknown, key: string) {
    const planned = await this.plan(input, key)

    if (planned instanceof ApplicationError) {
      return planned
    }

    if ("replay" in planned) {
      return { ...planned.replay, statements: [] }
    }

    const snapshot = planned.entry.toSnapshot()

    return {
      id: snapshot.id,
      revision: snapshot.expected_revision + 1,
      statements: this.entries.statements(planned.entry, key, []),
    }
  }
}
