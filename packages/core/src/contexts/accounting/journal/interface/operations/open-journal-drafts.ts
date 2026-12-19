import { z } from "zod"
import {
  journalEntryFieldsSchema,
  isBalancedJournalEntry,
  isConsistentJournalEntry,
  journalSourceSchema,
} from "@open-base/core/accounting/journal/domain/entry-command"
import {
  planJournalEntry,
  type JournalEntryPreparation,
  type JournalEntryStore,
} from "@open-base/core/accounting/journal/application/save-journal-entry"
import { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"
import { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"
import { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

/**
 * 他のcontextの記録から起こす仕訳の下書き。元の記録（請求書、経費、固定資産の償却など）を
 * `source` に必ず持ち、最初の版として下書きにする。取消の仕訳と新しい仕訳はここから作らない。
 */
export const journalDraftSchema = journalEntryFieldsSchema
  .extend({
    expected_revision: z.literal(0),
    source: journalSourceSchema,
    corrects: z.null(),
    status: z.literal("draft"),
    change: z.strictObject({ type: z.literal("drafted") }),
  })
  .refine(isBalancedJournalEntry, "journal_entry_unbalanced")
  .refine(isConsistentJournalEntry, "inconsistent journal entry")
export type JournalDraft = z.infer<typeof journalDraftSchema>

/**
 * 請求、経費、固定資産から仕訳の下書きを受ける公開操作。下書きは計上しない。計上は、仕訳の権限を
 * 持つ主体が承認を受けた後に行う。業務context同士は依存しないため、呼び出しと税額の計算は合成側
 * （`apps/web`）が組み立てる。同じ元の記録から取り消していない下書きを二つ作らない。
 */
export function openJournalDrafts(
  c: CatalogStorageContext,
  prepare: Pick<JournalEntryPreparation, "accountId" | "tax" | "references">,
) {
  const entries = new JournalEntryRepository(c)
  const store: JournalEntryStore = {
    entries,
    accounts: new JournalAccountRepository(c),
    periods: new JournalPeriodRepository(c),
  }
  const preparation: JournalEntryPreparation = {
    ...prepare,
    authorize: () => Promise.reject(new Error("journal drafts are never posted here")),
  }
  const plan = async (input: unknown, key: string) => {
    const parsed = journalDraftSchema.safeParse(input)
    if (!parsed.success) return "journal_draft_invalid" as const
    return planJournalEntry(store, parsed.data, key, preparation)
  }
  return {
    /**
     * 呼び出し側のバッチに並べる文を返す。元の記録の版の追記と同じバッチで実行すれば、どちらか
     * 一方だけが残ることはない。同じ冪等キーの再送は保存済みの版と空の文を返す。
     */
    async prepare(input: unknown, key: string) {
      const planned = await plan(input, key)
      if (typeof planned === "string") return planned
      if ("replay" in planned) return { ...planned.replay, statements: [] }
      const { snapshot } = planned.entry
      return {
        id: snapshot.id,
        revision: snapshot.expected_revision + 1,
        statements: entries.statements(planned.entry, key, planned.references),
      }
    },
    /** 下書きだけを保存する。 */
    async save(input: unknown, key: string) {
      const planned = await plan(input, key)
      if (typeof planned === "string") return planned
      if ("replay" in planned) return planned.replay
      return entries.save(planned.entry, key, planned.references)
    },
  }
}
