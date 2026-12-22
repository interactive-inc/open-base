import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { invoicePaymentRevisions as payments } from "@open-base/core/database/schema/accounting/invoice/invoices"
import {
  invoicePaymentSnapshotSchema,
  type InvoicePaymentEntity,
  type InvoicePaymentSnapshot,
} from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"
import { JournalDrafts } from "@open-base/core/accounting/journal/interface/operations/journal-drafts"
import type { InvoiceJournal } from "@open-base/core/accounting/invoice/domain/services/invoice-journal.service"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: payments, target: "invoice_payment" }
const parse = (row: { snapshot_json: string }) =>
  invoicePaymentSnapshotSchema.parse(JSON.parse(row.snapshot_json))

/** データベースのtriggerが拒否した理由。同時の消し込みの競合で、事前の確認をすり抜けたもの。 */
const TRIGGER_FAILURES = [
  "invoice_payment_final",
  "invoice_allocation_invalid",
  "invoice_overallocated",
  "journal_source_taken",
  "journal_account_invalid",
] as const

/** 入金の検索。受け取った日の範囲、取引先、消し込んだ請求書を組み合わせる。 */
type InvoicePaymentQuery = CatalogQuery &
  Readonly<{
    from?: string
    to?: string
    counterparty_id?: string
    invoice_id?: string
  }>

export class InvoicePaymentRepository {
  constructor(private readonly c: Context) {}

  /** 検索語は振込の照合に使う参照の文字列に一致させる。 */
  list(query: InvoicePaymentQuery) {
    const field = (path: string) => sql`json_extract(current.snapshot_json, ${path})`

    const conditions: SQL[] = [
      ...(query.from === undefined ? [] : [sql`${field("$.received_on")} >= ${query.from}`]),
      ...(query.to === undefined ? [] : [sql`${field("$.received_on")} <= ${query.to}`]),
      ...(query.counterparty_id === undefined
        ? []
        : [sql`${field("$.counterparty.id")} = ${query.counterparty_id}`]),
      ...(query.invoice_id === undefined
        ? []
        : [
            sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.allocations') allocation WHERE json_extract(allocation.value, '$.invoice_id') = ${query.invoice_id})`,
          ]),
    ]

    return this.c.var.revisions.read<InvoicePaymentSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(${field("$.reference")}, '')), lower(${search})) > 0`,
        scope: conditions.length ? and(...conditions) : undefined,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(payments, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /**
   * 版の追記と監査の文。triggerが消し込みを写し、
   * 請求書の残りを超える消し込みと、交付していない請求書への消し込みをデータベースでも拒否する。
   */
  private statements(entity: InvoicePaymentEntity, key: string) {
    const snapshot = entity.toSnapshot()
    const revision = snapshot.expected_revision + 1

    const columns = [
      payments.recordId,
      payments.revision,
      payments.actorAccountId,
      payments.requestId,
      payments.idempotencyKey,
      payments.recordedAt,
      payments.snapshotJson,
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
      sql`INSERT INTO ${payments} (${sql.join(columns, sql`, `)}) VALUES (${sql.join(
        values.map((value) => sql`${value}`),
        sql`, `,
      )})`,
    )

    return [
      ...this.c.var.revisions.access.guards,
      insert,
      ...this.c.var.revisions.access.audit(storage.target, snapshot.id, revision),
    ]
  }

  /** 版を一つ足す。`journal` は同じバッチで作る仕訳の下書き。作らない版では null。 */
  async save(
    entity: InvoicePaymentEntity,
    key: string,
    journal: ReturnType<InvoiceJournal["payment"]> | null,
  ) {
    const snapshot = entity.toSnapshot()
    const revision = snapshot.expected_revision + 1

    const prepared = journal ? await new JournalDrafts(this.c).prepare(journal, key) : null

    if (prepared instanceof ApplicationError) {
      return prepared
    }

    try {
      await this.c.env.DB.batch([...this.statements(entity, key), ...(prepared?.statements ?? [])])

      return { id: snapshot.id, revision }
    } catch (error) {
      const replay = toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select({
            record_id: payments.recordId,
            revision: payments.revision,
            snapshot_json: payments.snapshotJson,
          })
          .from(payments)
          .where(
            and(
              eq(payments.actorAccountId, this.c.var.revisions.access.accountId),
              eq(payments.idempotencyKey, key),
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

      if (/constraint|catalog_revision_conflict/i.test(message)) {
        return new ConflictError("invoice_payment_write_conflict", undefined, { cause: error })
      }

      throw error
    }
  }
}
