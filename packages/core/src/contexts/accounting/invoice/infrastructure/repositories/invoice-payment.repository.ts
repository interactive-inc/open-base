import { prepareRevision } from "@open-base/core/lib/d1/prepare-revision"
import { replayRevision } from "@open-base/core/lib/d1/replay-revision"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql, type SQL } from "drizzle-orm"
import { invoicePaymentRevisions as payments } from "@open-base/core/database/schema/accounting/invoice"
import { z } from "zod"
import { omitKeys } from "@open-base/core/lib/utils"
import { InvoicePaymentEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"
import { PaymentChangeValue } from "@open-base/core/accounting/invoice/domain/values/payment-change.value"
import { JournalDrafts } from "@open-base/core/accounting/journal/interface/operations/journal-drafts"
import type { InvoiceJournal } from "@open-base/core/accounting/invoice/domain/services/invoice-journal.service"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: payments, target: "invoice_payment" }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  counterparty: z.strictObject({ id: z.string(), revision: z.number(), name: z.string() }),
  received_on: z.string(),
  amount_minor: z.number(),
  method: z.enum(["bank_transfer", "cash", "other"]),
  reference: z.string().nullable(),
  allocations: z.array(z.strictObject({ invoice_id: z.string(), amount_minor: z.number() })),
  refunds: z
    .array(
      z.strictObject({
        id: z.uuid().lowercase(),
        refunded_on: z.string(),
        amount_minor: z.number(),
        method: z.enum(["bank_transfer", "cash", "other"]),
        reference: z.string().nullable(),
        status: z.enum(["active", "voided"]),
      }),
    )
    .optional(),
  approval: z
    .strictObject({ type: z.literal("approved"), application_number: z.number().int().positive() })
    .optional(),
  status: z.enum(["active", "voided"]),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("recorded") }),
    z.strictObject({ type: z.literal("reallocated") }),
    z.strictObject({ type: z.literal("voided") }),
    z.strictObject({ type: z.literal("refunded") }),
    z.strictObject({ type: z.literal("refund_voided"), refund_id: z.uuid().lowercase() }),
  ]),
  reason: z.string(),
  allocated_minor: z.number(),
  unapplied_minor: z.number(),
})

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

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      recordedAt: loaded.current?.recorded_at ?? null,
      latest: loaded.current ? this.parse(loaded.current) : null,
    }
  }

  /** 版を一つ足す。`journal` は同じバッチで作る仕訳の下書き。作らない版では null。 */
  async save(
    entity: InvoicePaymentEntity,
    key: string,
    journal: ReturnType<InvoiceJournal["payment"]> | null,
  ) {
    const db = this.c.env.DB
    const access = this.c.var.revisions.access
    const write = { destination: storage, key }
    const command = this.toRow(entity)

    const prepared = journal?.reverses
      ? await new JournalDrafts(this.c).prepareReversal(
          { ...journal, reverses: journal.reverses },
          key,
        )
      : journal
        ? await new JournalDrafts(this.c).prepare(journal, key)
        : null

    if (prepared instanceof ApplicationError) {
      return (
        (await replayRevision(db, access, {
          ...write,
          snapshot: JSON.stringify(command),
          cause: prepared,
        })) ?? prepared
      )
    }

    const revision = prepareRevision(db, access, { ...write, command })

    try {
      await db.batch([
        ...access.guards,
        revision.insert,
        ...revision.audit,
        ...(prepared?.statements ?? []),
      ])

      return { id: entity.id, revision: revision.revision }
    } catch (error) {
      const replay = await replayRevision(db, access, {
        ...write,
        snapshot: revision.snapshot,
        cause: error,
      })

      if (replay) {
        return replay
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

  private toRow(entity: InvoicePaymentEntity) {
    return {
      id: entity.version.id,
      expected_revision: entity.version.expected_revision,
      counterparty: entity.version.counterparty,
      received_on: entity.version.received_on,
      amount_minor: entity.version.amount_minor,
      method: entity.version.method,
      reference: entity.version.reference,
      allocations: entity.version.allocations,
      refunds: entity.version.refunds,
      approval: entity.version.approval,
      status: entity.version.status,
      change: entity.version.change,
      reason: entity.version.reason,
      allocated_minor: entity.version.allocatedMinor,
      unapplied_minor: entity.version.unappliedMinor,
    }
  }

  /** 保存したJSONから版を組み立てる。消し込みの合計は版から決まるので、食い違う行は壊れた記録として断る。 */
  private parse(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))
    const command = new PaymentChangeValue(omitKeys(row, ["allocated_minor", "unapplied_minor"]))

    if (
      row.allocated_minor !== command.allocatedMinor ||
      row.unapplied_minor !== command.unappliedMinor
    ) {
      throw new Error("inconsistent invoice payment")
    }

    return new InvoicePaymentEntity({ version: command })
  }
}
