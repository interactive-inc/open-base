import { and, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { invoicePaymentRevisions as payments } from "@open-base/core/database/schema/accounting/invoice/invoices"
import {
  invoicePaymentSnapshotSchema,
  type InvoicePaymentEntity,
  type InvoicePaymentSnapshot,
} from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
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
export type InvoicePaymentQuery = CatalogQuery &
  Readonly<{
    from?: string
    to?: string
    counterparty_id?: string
    invoice_id?: string
  }>

export class InvoicePaymentRepository {
  constructor(private readonly c: CatalogStorageContext) {}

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
    return readCatalogRevisions<InvoicePaymentSnapshot>(
      this.c,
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
    const { replay, current } = await loadCatalogRevision(this.c, payments, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /**
   * 版の追記と監査を、他のcontextの文と同じバッチに並べられる文にする。triggerが消し込みを写し、
   * 請求書の残りを超える消し込みと、交付していない請求書への消し込みをデータベースでも拒否する。
   */
  statements(
    entity: InvoicePaymentEntity,
    key: string,
    references: readonly D1PreparedStatement[],
  ) {
    const { db, guards, accountId, requestId, now } = this.c
    const snapshot = entity.snapshot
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
      accountId,
      requestId,
      key,
      now.toISOString(),
      JSON.stringify(snapshot),
    ]
    const insert = toD1Statement(
      db,
      sql`INSERT INTO ${payments} (${sql.join(columns, sql`, `)}) VALUES (${sql.join(
        values.map((value) => sql`${value}`),
        sql`, `,
      )})`,
    )
    return [
      ...guards,
      ...references,
      insert,
      ...this.c.audit(storage.target, snapshot.id, revision),
    ]
  }

  /** 版を一つ足す。`effects` は同じバッチで後に並べる他のcontextの文（仕訳の下書きなど）。 */
  async save(
    entity: InvoicePaymentEntity,
    key: string,
    references: readonly D1PreparedStatement[],
    effects: readonly D1PreparedStatement[] = [],
  ) {
    const { db, guards, accountId } = this.c
    const snapshot = entity.snapshot
    const revision = snapshot.expected_revision + 1
    try {
      await db.batch([...this.statements(entity, key, references), ...effects])
      return { id: snapshot.id, revision }
    } catch (error) {
      const replay = toD1Statement(
        db,
        new QueryBuilder()
          .select({
            record_id: payments.recordId,
            revision: payments.revision,
            snapshot_json: payments.snapshotJson,
          })
          .from(payments)
          .where(and(eq(payments.actorAccountId, accountId), eq(payments.idempotencyKey, key))),
      )
      const [result] = await db.batch<{
        record_id: string
        revision: number
        snapshot_json: string
      }>([replay, ...guards])
      const prior = result?.results[0]
      if (prior)
        return prior.snapshot_json === JSON.stringify(snapshot)
          ? { id: prior.record_id, revision: prior.revision }
          : ("idempotency_key_reused" as const)
      const message = error instanceof Error ? error.message : ""
      const failure = TRIGGER_FAILURES.find((code) => message.includes(code))
      if (failure) return failure
      if ((references.length || effects.length) && /malformed JSON|integer overflow/i.test(message))
        return "reference_unavailable" as const
      if (/constraint|catalog_revision_conflict/i.test(message))
        return "invoice_payment_write_conflict" as const
      throw error
    }
  }
}
