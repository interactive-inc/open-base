import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  invoiceIssues as issues,
  invoiceRevisions as invoices,
} from "@open-base/core/database/schema/accounting/invoice/invoices"
import {
  invoiceSnapshotSchema,
  type InvoiceSnapshot,
  InvoiceEntity,
} from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import type { InvoiceOriginalTarget } from "@open-base/core/accounting/invoice/domain/services/check-invoice-original.service"
import { invoiceTaxRules } from "@open-base/core/accounting/invoice/lib/invoice-tax-rules"
import { JournalDrafts } from "@open-base/core/accounting/journal/interface/operations/journal-drafts"
import type { InvoiceJournal } from "@open-base/core/accounting/invoice/domain/services/invoice-journal.service"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: invoices, target: "invoice" }
const parse = (row: { snapshot_json: string }) =>
  invoiceSnapshotSchema.parse(JSON.parse(row.snapshot_json))

/** データベースのtriggerが拒否した理由。保存の時の競合で、事前の確認をすり抜けたものを返す。 */
const TRIGGER_FAILURES = [
  "invoice_final",
  "invoice_content_changed",
  "invoice_amount_mismatch",
  "invoice_original_invalid",
  "invoice_return_exceeds",
  "invoice_replacement_invalid",
  "invoice_void_unsettled",
  "invoice_order_line_billed",
  "invoice_contract_period_billed",
  "invoice_contact_invalid",
  "journal_source_taken",
  "journal_account_invalid",
] as const

/** 請求書の検索。交付の日の範囲、取引先、状態、種類を組み合わせる。 */
type InvoiceQuery = CatalogQuery &
  Readonly<{
    from?: string
    to?: string
    counterparty_id?: string
    status?: InvoiceSnapshot["status"]
    kind?: InvoiceSnapshot["kind"]
  }>

/** 最新の版。`latest` の別名で、記録ごとに最も大きい版を選ぶ。 */
const latestRevision = (record: SQL) =>
  sql`(SELECT max(${invoices.revision}) FROM ${invoices} WHERE ${invoices.recordId} = ${record})`

export class InvoiceRepository {
  constructor(private readonly c: Context) {}

  /**
   * 検索語は備考と明細の取引の内容のほか、元の請求書の識別子に一致させる。下書きと交付した請求書には
   * 申請に回す本文を、交付した請求書には交付の番号と時刻を付ける。
   */
  async list(query: InvoiceQuery) {
    const field = (path: string) => sql`json_extract(current.snapshot_json, ${path})`

    const conditions: SQL[] = [
      ...(query.from === undefined ? [] : [sql`${field("$.issued_on")} >= ${query.from}`]),
      ...(query.to === undefined ? [] : [sql`${field("$.issued_on")} <= ${query.to}`]),
      ...(query.counterparty_id === undefined
        ? []
        : [sql`${field("$.counterparty.id")} = ${query.counterparty_id}`]),
      ...(query.status === undefined ? [] : [sql`${field("$.status")} = ${query.status}`]),
      ...(query.kind === undefined ? [] : [sql`${field("$.kind")} = ${query.kind}`]),
    ]

    const rows = await this.c.var.revisions.read<InvoiceSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(${field("$.note")}, '')), lower(${search})) > 0 OR ${field("$.original.invoice_id")} = ${search} OR EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.lines') line WHERE instr(lower(json_extract(line.value, '$.description')), lower(${search})) > 0)`,
        scope: conditions.length ? and(...conditions) : undefined,
      },
      query,
    )

    const numbers = await this.issues(rows.map((row) => row.record_id))

    return rows.map((row) => {
      const revision = row.revision

      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const parsed = invoiceSnapshotSchema.parse({ ...snapshot, expected_revision: revision - 1 })

      return {
        ...row,
        approval_payload: InvoiceEntity.approvalPayloadOf(parsed),
        issue: numbers.get(row.record_id) ?? null,
      }
    })
  }

  private async issues(ids: readonly string[]) {
    if (ids.length === 0) {
      return new Map<string, { number: number; issued_at: string }>()
    }

    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ invoice_id: issues.invoiceId, number: issues.number, issued_at: issues.issuedAt })
        .from(issues)
        .where(
          sql`${issues.invoiceId} IN (SELECT value FROM json_each(${JSON.stringify([...new Set(ids)])}))`,
        ),
    )

    const result = (
      await this.c.env.DB.batch<{
        invoice_id: string
        number: number
        issued_at: string
      }>([statement, ...this.c.var.revisions.access.guards])
    )[0]

    return new Map(
      (result?.results ?? []).map((row) => [
        row.invoice_id,
        { number: row.number, issued_at: row.issued_at },
      ]),
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(invoices, {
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

  /**
   * 元の請求書の最新の版と、他の返還の請求書のうち交付して取り消していないもので返した、税率の組ごとの
   * 税込の額。照合に使い、利用者には返さない。
   */
  async findOriginal(id: string, excluding: string): Promise<InvoiceOriginalTarget | null> {
    const original = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ snapshot_json: invoices.snapshotJson })
        .from(invoices)
        .where(and(eq(invoices.recordId, id), eq(invoices.revision, latestRevision(sql`${id}`)))),
    )

    const returns = toD1Statement(
      this.c.env.DB,
      sql`SELECT current.snapshot_json AS snapshot_json FROM ${invoices} current
        WHERE json_extract(current.snapshot_json, '$.original.invoice_id') = ${id}
          AND json_extract(current.snapshot_json, '$.kind') = 'return'
          AND json_extract(current.snapshot_json, '$.status') = 'issued'
          AND current.record_id != ${excluding}
          AND current.revision = (SELECT max(other.revision) FROM ${invoices} other WHERE other.record_id = current.record_id)`,
    )

    const batch2 = await this.c.env.DB.batch<{ snapshot_json: string }>([
      original,
      returns,
      ...this.c.var.revisions.access.guards,
    ])

    const found = batch2[0]
    const returned = batch2[1]
    const row = found?.results[0]

    if (!row) {
      return null
    }

    const snapshot = parse(row)
    const totals = new Map<string, bigint>()

    for (const item of returned?.results ?? []) {
      for (const group of parse(item).tax_result.groups) {
        const key = invoiceTaxRules.groupKey(group)

        totals.set(key, (totals.get(key) ?? 0n) + BigInt(group.total_minor))
      }
    }

    return {
      kind: snapshot.kind,
      status: snapshot.status,
      counterparty_id: snapshot.counterparty.id,
      issued_on: snapshot.issued_on,
      tax_result: snapshot.tax_result,
      returned: [...totals].map((entry) => ({ key: entry[0], total_minor: Number(entry[1]) })),
    }
  }

  /**
   * 版の追記と監査の文。交付の版はtriggerが交付の番号を
   * 振り、返還の上限、修正の結び付き、受注の明細と契約の期間の二重の請求をデータベースでも拒否する。
   */
  private statements(entity: InvoiceEntity, key: string) {
    const snapshot = entity.toSnapshot()
    const revision = snapshot.expected_revision + 1

    const columns = [
      invoices.recordId,
      invoices.revision,
      invoices.actorAccountId,
      invoices.requestId,
      invoices.idempotencyKey,
      invoices.recordedAt,
      invoices.snapshotJson,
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
      sql`INSERT INTO ${invoices} (${sql.join(columns, sql`, `)}) VALUES (${sql.join(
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

  /**
   * 版を一つ足す。`journal` は同じバッチで作る仕訳の下書き。作らない版では null。
   * 同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
   */
  async save(
    entity: InvoiceEntity,
    key: string,
    journal: ReturnType<InvoiceJournal["invoice"]> | null,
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
            record_id: invoices.recordId,
            revision: invoices.revision,
            snapshot_json: invoices.snapshotJson,
          })
          .from(invoices)
          .where(
            and(
              eq(invoices.actorAccountId, this.c.var.revisions.access.accountId),
              eq(invoices.idempotencyKey, key),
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
        return new ConflictError("invoice_write_conflict", undefined, { cause: error })
      }

      throw error
    }
  }
}
