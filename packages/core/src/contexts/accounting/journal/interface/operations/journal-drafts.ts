import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { z } from "zod"
import { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import {
  planJournalEntry,
  type JournalDraftChecks,
} from "@open-base/core/accounting/journal/lib/plan-journal-entry"
import { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"
import { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"
import { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"

/**
 * 他のcontextの記録から起こす仕訳の下書き。元の記録（請求書、経費、固定資産の償却など）を
 * `source` に必ず持ち、最初の版として下書きにする。取消の仕訳と新しい仕訳はここから作らない。
 */
export const journalDraftSchema = EntryChangeValue.fieldsSchema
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
 * 持つ主体が承認を受けた後に行う。業務context同士は依存しないため、呼び出しと税額の計算は合成側
 * （`apps/web`）が組み立てる。同じ元の記録から取り消していない下書きを二つ作らない。
 */
export class JournalDrafts {
  private readonly entries: JournalEntryRepository

  constructor(
    private readonly c: Context,
    private readonly options: JournalDraftChecks<D1PreparedStatement>,
  ) {
    this.entries = new JournalEntryRepository(c)
    Object.freeze(this)
  }

  private async plan(input: unknown, key: string) {
    const parsed = journalDraftSchema.safeParse(input)

    if (!parsed.success) {
      return new ConflictError("journal_draft_invalid")
    }

    const sources = {
      ...this.options,
      authorize: () => Promise.reject(new Error("journal drafts are never posted here")),
      journalEntryRepository: this.entries,
      journalAccountRepository: new JournalAccountRepository(this.c),
      journalPeriodRepository: new JournalPeriodRepository(this.c),
    }

    return planJournalEntry(sources, parsed.data, key)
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
      statements: this.entries.statements(planned.entry, key, planned.references),
    }
  }

  /** 下書きだけを保存する。 */
  async save(input: unknown, key: string) {
    const planned = await this.plan(input, key)

    if (planned instanceof ApplicationError) {
      return planned
    }

    if ("replay" in planned) {
      return planned.replay
    }

    return this.entries.save(planned.entry, key, planned.references)
  }
}
