import { JournalEvidenceAdapter } from "@open-base/core/accounting/journal/infrastructure/adapters/journal-evidence.adapter"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  journalEntryRevisions as entries,
  journalPostings as postings,
} from "@open-base/core/database/schema/accounting/journal/journals"
import {
  journalEntrySnapshotSchema,
  type JournalEntrySnapshot,
  JournalEntryEntity,
} from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"
import type { JournalCorrectionTarget } from "@open-base/core/accounting/journal/domain/services/check-entry-correction.service"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: entries, target: "journal_entry" }
const parse = (row: { snapshot_json: string }) =>
  journalEntrySnapshotSchema.parse(JSON.parse(row.snapshot_json))

/** データベースのtriggerが拒否した理由。保存の時の競合で、事前の確認をすり抜けたものを返す。 */
const TRIGGER_FAILURES = [
  "journal_period_closed",
  "journal_entry_final",
  "journal_entry_unbalanced",
  "journal_source_taken",
  "journal_reversal_invalid",
  "journal_replacement_unreversed",
  "journal_account_invalid",
] as const

/**
 * 仕訳の検索。取引の日付、金額（借方の合計）、取引先を範囲で指定し、組み合わせられる。
 * 電子帳簿保存法の優良な電子帳簿の検索の要件に合わせる。
 */
type JournalEntryQuery = CatalogQuery &
  Readonly<{
    from?: string
    to?: string
    min_amount?: number
    max_amount?: number
    counterparty_id?: string
    status?: "draft" | "posted" | "discarded"
  }>

type PostingRow = {
  entry_id: string
  number: number
  posted_at: string
  reversed_by: string | null
  replaced_by: string
}

export class JournalEntryRepository {
  constructor(private readonly c: Context) {}

  /**
   * 検索語は摘要のほか、元の記録の識別子に一致させる。下書きには申請の本文を、計上した仕訳には
   * 計上の番号と、取消の仕訳と新しい仕訳の識別子を付ける。
   */
  async list(query: JournalEntryQuery) {
    const field = (path: string) => sql`json_extract(current.snapshot_json, ${path})`

    const conditions: SQL[] = [
      ...(query.from === undefined ? [] : [sql`${field("$.entry_date")} >= ${query.from}`]),
      ...(query.to === undefined ? [] : [sql`${field("$.entry_date")} <= ${query.to}`]),
      ...(query.min_amount === undefined
        ? []
        : [sql`${field("$.total_minor")} >= ${query.min_amount}`]),
      ...(query.max_amount === undefined
        ? []
        : [sql`${field("$.total_minor")} <= ${query.max_amount}`]),
      ...(query.counterparty_id === undefined
        ? []
        : [sql`${field("$.counterparty.id")} = ${query.counterparty_id}`]),
      ...(query.status === undefined ? [] : [sql`${field("$.status")} = ${query.status}`]),
    ]

    const rows = await this.c.var.revisions.read<JournalEntrySnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(${field("$.description")}), lower(${search})) > 0 OR ${field("$.source.record_id")} = ${search}`,
        scope: conditions.length ? and(...conditions) : undefined,
      },
      query,
    )

    const posted = rows.filter((row) => row.status === "posted").map((row) => row.record_id)
    const details = await this.postings(posted)

    return rows.map((row) => {
      const revision = row.revision

      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const parsed = journalEntrySnapshotSchema.parse({
        ...snapshot,
        expected_revision: revision - 1,
      })

      const posting = details.get(row.record_id)

      return {
        ...row,
        approval_payload: JournalEntryEntity.approvalPayloadOf(parsed),
        posting: posting
          ? {
              number: posting.number,
              posted_at: posting.posted_at,
              reversed_by: posting.reversed_by,
              replaced_by: JSON.parse(posting.replaced_by) as string[],
            }
          : null,
      }
    })
  }

  private async postings(ids: readonly string[]) {
    if (ids.length === 0) {
      return new Map<string, PostingRow>()
    }

    const statement = toD1Statement(
      this.c.env.DB,
      sql`SELECT p.entry_id, p.number, p.posted_at,
        (SELECT r.entry_id FROM ${postings} r WHERE r.reverses_entry_id = p.entry_id) AS reversed_by,
        (SELECT json_group_array(n.entry_id) FROM ${postings} n WHERE n.replaces_entry_id = p.entry_id) AS replaced_by
      FROM ${postings} p WHERE p.entry_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`,
    )

    const result = (
      await this.c.env.DB.batch<PostingRow>([statement, ...this.c.var.revisions.access.guards])
    )[0]

    return new Map((result?.results ?? []).map((row) => [row.entry_id, row]))
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(entries, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
      recordedAt: current?.recorded_at ?? null,
    }
  }

  /** 訂正する元の仕訳の最新の版と、取消の仕訳を計上したか。照合に使い、利用者には返さない。 */
  async findCorrectionTarget(id: string): Promise<JournalCorrectionTarget | null> {
    const latest = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ snapshot_json: entries.snapshotJson })
        .from(entries)
        .where(eq(entries.recordId, id))
        .orderBy(desc(entries.revision))
        .limit(1),
    )

    const reversal = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ entry_id: postings.entryId })
        .from(postings)
        .where(eq(postings.reversesEntryId, id)),
    )

    const batch2 = await this.c.env.DB.batch<{ snapshot_json?: string; entry_id?: string }>([
      latest,
      reversal,
      ...this.c.var.revisions.access.guards,
    ])

    const found = batch2[0]
    const reversed = batch2[1]
    const row = found?.results[0]

    if (!row?.snapshot_json) {
      return null
    }

    return {
      snapshot: parse({ snapshot_json: row.snapshot_json }),
      reversed: (reversed?.results.length ?? 0) > 0,
    }
  }

  /**
   * 版の追記と監査を、他のcontextのバッチにも並べられる文にする。計上の版はtriggerが計上の番号と
   * 明細を写し、締めた期間、貸借の不一致、訂正の重複をデータベースでも拒否する。
   */
  statements(entry: JournalEntryEntity, key: string, evidence: readonly D1PreparedStatement[]) {
    const snapshot = entry.toSnapshot()
    const revision = snapshot.expected_revision + 1

    const columns = [
      entries.recordId,
      entries.revision,
      entries.actorAccountId,
      entries.requestId,
      entries.idempotencyKey,
      entries.recordedAt,
      entries.snapshotJson,
    ].map((column) => sql.identifier(column.name))

    const values = [
      snapshot.id,
      revision,
      this.c.var.revisions.access.accountId,
      this.c.var.revisions.access.requestId,
      key,
      this.c.var.revisions.access.now.toISOString(),
      JSON.stringify(snapshot),
    ]

    const insert = toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${entries} (${sql.join(columns, sql`, `)}) VALUES (${sql.join(
        values.map((value) => sql`${value}`),
        sql`, `,
      )})`,
    )

    return [
      ...this.c.var.revisions.access.guards,
      ...evidence,
      insert,
      ...this.c.var.revisions.access.audit(storage.target, snapshot.id, revision),
    ]
  }

  /** 版を一つ足し、新しく結ぶ証憑の添付を同時に紐付ける。 */
  async save(entry: JournalEntryEntity, key: string) {
    const evidence = await new JournalEvidenceAdapter(this.c).prepare(entry)

    if (evidence instanceof ApplicationError) {
      return evidence
    }

    const snapshot = entry.toSnapshot()
    const revision = snapshot.expected_revision + 1

    try {
      await this.c.env.DB.batch(this.statements(entry, key, evidence))

      return { id: snapshot.id, revision }
    } catch (error) {
      const replay = toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select({
            record_id: entries.recordId,
            revision: entries.revision,
            snapshot_json: entries.snapshotJson,
          })
          .from(entries)
          .where(
            and(
              eq(entries.actorAccountId, this.c.var.revisions.access.accountId),
              eq(entries.idempotencyKey, key),
            ),
          ),
      )

      const result = (
        await this.c.env.DB.batch<{
          record_id: string
          revision: number
          snapshot_json: string
        }>([replay, ...this.c.var.revisions.access.guards])
      )[0]

      const prior = result?.results[0]

      if (prior) {
        return prior.snapshot_json === JSON.stringify(snapshot)
          ? { id: prior.record_id, revision: prior.revision }
          : new ConflictError("idempotency_key_reused")
      }

      const message = error instanceof Error ? error.message : ""
      const failure = TRIGGER_FAILURES.find((code) => message.includes(code))

      if (failure) {
        return new ConflictError(failure, undefined, { cause: error })
      }

      if (evidence.length && /malformed JSON|integer overflow/i.test(message)) {
        return new ConflictError("journal_evidence_invalid", undefined, { cause: error })
      }

      if (/constraint|catalog_revision_conflict/i.test(message)) {
        return new ConflictError("journal_entry_write_conflict", undefined, { cause: error })
      }

      throw error
    }
  }
}
