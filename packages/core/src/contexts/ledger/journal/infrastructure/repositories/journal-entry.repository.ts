import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { JournalEvidenceAdapter } from "@open-base/core/ledger/journal/infrastructure/adapters/journal-evidence.adapter"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, desc, eq, notExists, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  journalEntryRevisions as entries,
  journalPostings as postings,
} from "@open-base/core/database/schema/ledger/journal"
import { z } from "zod"
import { JournalEntryEntity } from "@open-base/core/ledger/journal/domain/entities/journal-entry.entity"
import { EntryChangeValue } from "@open-base/core/ledger/journal/domain/values/entry-change.value"
import { JournalTaxResultValue } from "@open-base/core/ledger/journal/domain/values/journal-tax-result.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: entries, target: "journal_entry" }

const ratioSchema = z.strictObject({ numerator: z.number(), denominator: z.number() })

/** 保存した版の、借方か貸方の税額。 */
const taxSideSchema = z.strictObject({
  consideration_minor: z.number(),
  tax_minor: z.number(),
  total_minor: z.number(),
  groups: z.array(
    z.strictObject({
      kind: z.string(),
      reduced: z.boolean(),
      rate: ratioSchema.nullable(),
      rate_percent: z.number().nullable(),
      national_rate: ratioSchema.nullable(),
      consideration_minor: z.number(),
      tax_minor: z.number(),
      total_minor: z.number(),
      lines: z.array(z.number()),
    }),
  ),
  lines: z.array(
    z.strictObject({
      index: z.number(),
      category: z.string(),
      taxed_on: z.string(),
      date_basis: z.string(),
      transitional: z.record(z.string(), z.string()).nullable(),
      rule_version: z.string(),
      rate: ratioSchema.nullable(),
      reduced: z.boolean(),
    }),
  ),
  rule_versions: z.array(z.string()),
})

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  fiscal_transfer: z
    .strictObject({
      from: z.string(),
      to: z.string(),
      equity_code: z.string(),
      last_posting_number: z.number().int().nonnegative(),
    })
    .optional(),
  organization_id: z.uuid().lowercase().optional(),
  entry_date: z.string(),
  description: z.string(),
  counterparty: z
    .strictObject({ id: z.string(), revision: z.number(), name: z.string() })
    .nullable(),
  lines: z.array(
    z.strictObject({
      side: z.enum(["debit", "credit"]),
      account_code: z.string(),
      sub_account_code: z.string().nullable(),
      amount_minor: z.number(),
      role: z.enum(["amount", "tax"]),
      tax: z
        .strictObject({
          category: z.string(),
          taxed_on: z.string(),
          date_basis: z.string(),
          transitional: z.record(z.string(), z.string()).nullable(),
        })
        .nullable(),
      memo: z.string().nullable(),
      project_id: z.string().optional(),
      organization_id: z.string().optional(),
    }),
  ),
  tax: z
    .strictObject({
      price_basis: z.enum(["exclusive", "inclusive"]),
      rounding: z.enum(["floor", "ceil", "half_up"]).nullable(),
    })
    .nullable(),
  source: z
    .strictObject({ context: z.string(), record_id: z.string(), revision: z.number() })
    .nullable(),
  corrects: z
    .strictObject({ entry_id: z.string(), kind: z.enum(["reversal", "replacement"]) })
    .nullable(),
  evidence: z.array(
    z.strictObject({
      attachment_id: z.string(),
      sha256: z.string(),
      file_name: z.string(),
      content_type: z.string(),
      byte_size: z.number(),
    }),
  ),
  status: z.enum(["draft", "posted", "discarded"]),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({ type: z.literal("revised") }),
    z.strictObject({ type: z.literal("posted"), application_number: z.number() }),
    z.strictObject({ type: z.literal("discarded") }),
  ]),
  reason: z.string(),
  total_minor: z.number(),
  prepared_by: z.uuid(),
  approval: z
    .strictObject({
      application_number: z.number().int().positive().max(2147483647),
      entry_revision: z.number().int().min(1),
    })
    .nullable(),
  tax_result: z
    .strictObject({
      price_basis: z.enum(["exclusive", "inclusive"]),
      rounding: z.enum(["floor", "ceil", "half_up"]),
      rounding_source: z.enum(["entry", "profile"]),
      profile: z.strictObject({ id: z.string(), revision: z.number() }).nullable(),
      debit: taxSideSchema.nullable(),
      credit: taxSideSchema.nullable(),
    })
    .nullable(),
})

/** データベースのtriggerが拒否した理由。保存の時の競合で、事前の確認をすり抜けたものを返す。 */
const TRIGGER_FAILURES = [
  "journal_period_closed",
  "journal_transfer_stale",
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

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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
      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const entry = this.restore({ ...snapshot, expected_revision: row.revision - 1 })
      const posting = details.get(row.record_id)

      return {
        ...row,
        approval_payload: entry.approvalPayload,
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

  /** 判断する申請の明細を確かめるため、指定した版だけを読む。 */
  async find(id: string, revision: number) {
    return this.c.var.revisions.snapshot(entries, { id, revision }, (value) => this.restore(value))
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(entries, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      latest: loaded.current ? this.parse(loaded.current) : null,
      recordedAt: loaded.current?.recorded_at ?? null,
    }
  }

  /** 元の記録に結び付いた計上済みの仕訳を探す。既に逆仕訳で取り消されたものは除く。 */
  async findPostedSource(
    source: Readonly<{ context: string; record_id: string; revision: number | null }>,
  ) {
    const query = this.postedSourceQuery(source)

    const response = await this.c.env.DB.batch<{ snapshot_json: string }>([
      toD1Statement(this.c.env.DB, query),
      ...this.c.var.revisions.access.guards,
    ])

    const row = response[0]?.results[0]

    return row ? this.parse(row) : null
  }

  /** 元の記録から起こして、まだ計上も取り消しもしていない下書き。 */
  async findDraftSource(
    source: Readonly<{ context: string; record_id: string; revision: number | null }>,
  ) {
    const statement = toD1Statement(
      this.c.env.DB,
      sql`SELECT current.snapshot_json AS snapshot_json FROM ${entries} current
        WHERE json_extract(current.snapshot_json, '$.source.record_id') = ${source.record_id}
          AND json_extract(current.snapshot_json, '$.source.context') = ${source.context}
          AND (${source.revision} IS NULL OR json_extract(current.snapshot_json, '$.source.revision') = ${source.revision})
          AND json_extract(current.snapshot_json, '$.status') = 'draft'
          AND current.revision = (SELECT max(other.revision) FROM ${entries} other WHERE other.record_id = current.record_id)
        LIMIT 1`,
    )

    const response = await this.c.env.DB.batch<{ snapshot_json: string }>([
      statement,
      ...this.c.var.revisions.access.guards,
    ])

    const row = response[0]?.results[0]

    return row ? this.parse(row) : null
  }

  guardUnposted(source: Readonly<{ context: string; record_id: string; revision: number | null }>) {
    return batchGuard(this.c.env.DB, notExists(this.postedSourceQuery(source)))
  }

  private postedSourceQuery(
    source: Readonly<{ context: string; record_id: string; revision: number | null }>,
  ) {
    return new QueryBuilder()
      .select({ snapshot_json: entries.snapshotJson })
      .from(entries)
      .where(
        and(
          sql`json_extract(${entries.snapshotJson}, '$.source.record_id') = ${source.record_id}`,
          sql`json_extract(${entries.snapshotJson}, '$.source.context') = ${source.context}`,
          source.revision === null
            ? undefined
            : sql`json_extract(${entries.snapshotJson}, '$.source.revision') = ${source.revision}`,
          sql`json_extract(${entries.snapshotJson}, '$.status') = 'posted'`,
          sql`NOT EXISTS (SELECT 1 FROM ${postings} WHERE ${postings.reversesEntryId} = ${entries.recordId})`,
        ),
      )
      .limit(1)
  }

  /** 訂正する元の仕訳の最新の版と、取消の仕訳を計上したか。照合に使い、利用者には返さない。 */
  async findCorrectionTarget(id: string) {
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
      entry: this.parse({ snapshot_json: row.snapshot_json }).version,
      reversed: (reversed?.results.length ?? 0) > 0,
    }
  }

  /**
   * 版の追記と監査を、他のcontextのバッチにも並べられる文にする。計上の版はtriggerが計上の番号と
   * 明細を写し、締めた期間、貸借の不一致、訂正の重複をデータベースでも拒否する。
   */
  statements(entry: JournalEntryEntity, key: string, evidence: readonly D1PreparedStatement[]) {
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
      entry.id,
      entry.revision,
      this.c.var.revisions.access.accountId,
      this.c.var.revisions.access.requestId,
      key,
      this.c.var.revisions.access.now.toISOString(),
      JSON.stringify(this.toRow(entry)),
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
      ...this.c.var.revisions.access.audit({
        targetType: storage.target,
        targetId: entry.id,
        revision: entry.revision,
        action: `${storage.target}.record.saved`,
      }),
    ]
  }

  /** 版を一つ足し、新しく結ぶ証憑の添付を同時に紐付ける。 */
  async save(entry: JournalEntryEntity, key: string, sourceGuard?: D1PreparedStatement) {
    const evidence = await new JournalEvidenceAdapter(this.c).prepare(entry)

    if (evidence instanceof ApplicationError) {
      return evidence
    }

    try {
      await this.c.env.DB.batch(
        this.statements(entry, key, sourceGuard ? [sourceGuard, ...evidence] : evidence),
      )

      return { id: entry.id, revision: entry.revision }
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
        return prior.snapshot_json === JSON.stringify(this.toRow(entry))
          ? { id: prior.record_id, revision: prior.revision }
          : new ConflictError("idempotency_key_reused")
      }

      const message = error instanceof Error ? error.message : ""
      const failure = TRIGGER_FAILURES.find((code) => message.includes(code))

      if (failure) {
        return new ConflictError(failure, undefined, { cause: error })
      }

      if (sourceGuard && /malformed JSON/i.test(message)) {
        return new ConflictError("journal_source_voided", undefined, { cause: error })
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

  private toRow(entry: JournalEntryEntity): z.infer<typeof rowSchema> {
    return {
      id: entry.version.id,
      expected_revision: entry.version.expected_revision,
      entry_date: entry.version.entry_date,
      organization_id: entry.version.organization_id,
      fiscal_transfer: entry.version.fiscal_transfer,
      description: entry.version.description,
      counterparty: entry.version.counterparty,
      lines: entry.version.lines,
      tax: entry.version.tax,
      source: entry.version.source,
      corrects: entry.version.corrects,
      evidence: entry.version.evidence,
      status: entry.version.status,
      change: entry.version.change,
      reason: entry.version.reason,
      total_minor: entry.version.totalMinor,
      prepared_by: entry.preparedBy,
      approval: entry.approval,
      tax_result: entry.taxResult,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  /** 保存したJSONから版を組み立てる。合計は版から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    const command = new EntryChangeValue(
      omitKeys(row, ["total_minor", "prepared_by", "approval", "tax_result"]),
    )

    if (command.totalMinor !== row.total_minor) {
      throw new Error("inconsistent journal entry")
    }

    return new JournalEntryEntity({
      version: command,
      preparedBy: row.prepared_by,
      approval: row.approval,
      taxResult: row.tax_result && new JournalTaxResultValue(row.tax_result),
      addedEvidence: [],
    })
  }
}
