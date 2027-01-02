import { IsTaxProfileVersionCurrent } from "@open-base/core/accounting/tax/interface/queries/is-tax-profile-version-current"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { replayRevision } from "@open-base/core/lib/d1/replay-revision"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  invoiceIssues as issues,
  invoiceRevisions as invoices,
} from "@open-base/core/database/schema/accounting/invoice"
import { z } from "zod"
import { InvoiceEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import { InvoiceTaxingValue } from "@open-base/core/accounting/invoice/domain/values/invoice-taxing.value"
import { prepareRevision } from "@open-base/core/lib/d1/prepare-revision"
import { PrepareBillingPlanInvoice } from "@open-base/core/accounting/billing/interface/operations/prepare-billing-plan-invoice"
import { JournalDrafts } from "@open-base/core/accounting/journal/interface/operations/journal-drafts"
import type { InvoiceJournal } from "@open-base/core/accounting/invoice/domain/services/invoice-journal.service"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type ContractProof = Readonly<{
  id: string
  revision: number
  customerId: string
  from: string
  to: string
  pricing:
    | { method: "none" }
    | { method: "fixed"; currency: string; amount_minor: number }
    | {
        method: "recurring"
        currency: string
        amount_minor: number
        interval: "monthly" | "quarterly" | "yearly"
        anchor: string
      }
    | { method: "unit"; currency: string; unit_minor: number }
  guard: D1PreparedStatement
}>

const storage = { table: invoices, target: "invoice" }

const ratioSchema = z.strictObject({ numerator: z.number(), denominator: z.number() })

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  kind: z.enum(["invoice", "return"]),
  number: z.string().optional(),
  billing_plan: z.strictObject({ id: z.uuid(), revision: z.number(), line: z.number() }).optional(),
  original: z.strictObject({ invoice_id: z.string() }).nullable(),
  basis: z
    .discriminatedUnion("type", [
      z.strictObject({ type: z.literal("order"), order_id: z.string() }),
      z.strictObject({
        type: z.literal("contract"),
        contract_id: z.string(),
        contract_revision: z.number(),
        period: z.strictObject({ starts_on: z.string(), ends_on: z.string() }),
      }),
    ])
    .nullable(),
  counterparty: z.strictObject({ id: z.string(), revision: z.number(), name: z.string() }),
  /** 連絡先を足す前に保存した版は持たない。 */
  contact: z.strictObject({ id: z.string(), revision: z.number() }).nullable().default(null),
  issued_on: z.string(),
  due_on: z.string().nullable(),
  price_basis: z.enum(["exclusive", "inclusive"]),
  lines: z.array(
    z.strictObject({
      description: z.string(),
      quantity: z.number(),
      unit_minor: z.number(),
      discount_minor: z.number(),
      amount_minor: z.number(),
      tax: z.strictObject({
        category: z.string(),
        taxed_on: z.string(),
        date_basis: z.string(),
        transitional: z.record(z.string(), z.string()).nullable(),
      }),
      order_line: z.number().nullable(),
      order_start: z.number().optional(),
    }),
  ),
  note: z.string().nullable(),
  status: z.enum(["draft", "issued", "voided", "discarded"]),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({ type: z.literal("revised") }),
    z.strictObject({
      type: z.literal("issued"),
      copy: z
        .strictObject({
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
          byte_size: z.number().int().positive(),
        })
        .optional(),
      application_number: z.number(),
    }),
    z.strictObject({ type: z.literal("voided"), application_number: z.number() }),
    z.strictObject({ type: z.literal("discarded") }),
  ]),
  reason: z.string(),
  issuer: z.strictObject({
    name: z.string(),
    registration_number: z.string().nullable(),
    profile: z.strictObject({ id: z.string(), revision: z.number() }),
  }),
  tax_result: z.strictObject({
    currency: z.literal("JPY"),
    price_basis: z.enum(["exclusive", "inclusive"]),
    rounding: z.enum(["floor", "ceil", "half_up"]),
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
    consideration_minor: z.number(),
    tax_minor: z.number(),
    total_minor: z.number(),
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
  }),
  total_minor: z.number().int().positive(),
  prepared_by: z.uuid(),
  approval: z
    .strictObject({
      application_number: z.number().int().positive().max(2147483647),
      invoice_revision: z.number().int().min(1),
    })
    .nullable(),
})

/** データベースのtriggerが拒否した理由。保存の時の競合で、事前の確認をすり抜けたものを返す。 */
const TRIGGER_FAILURES = [
  "invoice_final",
  "invoice_content_changed",
  "invoice_amount_mismatch",
  "invoice_original_invalid",
  "invoice_return_exceeds",
  "invoice_replacement_invalid",
  "invoice_void_unsettled",
  "invoice_order_mismatch",
  "invoice_order_line_billed",
  "invoice_contract_period_billed",
  "invoice_contact_invalid",
  "invoice_number_taken",
  "journal_source_taken",
  "journal_account_invalid",
] as const

/** 請求書の検索。交付の日の範囲、取引先、状態、種類、会社が付けた番号を組み合わせる。 */
type InvoiceQuery = CatalogQuery &
  Readonly<{
    from?: string
    to?: string
    counterparty_id?: string
    status?: "draft" | "issued" | "voided" | "discarded"
    kind?: "invoice" | "return"
    number?: string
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
      // 項目の場所を束縛すると索引が使われないので、番号は場所を文に書く。
      ...(query.number === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.number') = ${query.number}`]),
    ]

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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
      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const invoice = this.restore({ ...snapshot, expected_revision: row.revision - 1 })

      return {
        ...row,
        approval_payload: invoice.approvalPayload,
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

  /** 判断する申請の明細を確かめるため、指定した版だけを読む。 */
  async find(id: string, revision: number) {
    return this.c.var.revisions.snapshot(invoices, { id, revision }, (value) => this.restore(value))
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(invoices, {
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

  /**
   * 元の請求書の最新の版と、他の返還の請求書のうち交付して取り消していないものの税額。照合に使い、利用者には
   * 返さない。
   */
  async findOriginal(id: string, excluding: string) {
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

    const invoice = this.parse(row)

    return {
      invoice: invoice.version,
      taxing: invoice.taxing,
      returned: (returned?.results ?? []).map((item) => this.parse(item).taxing),
    }
  }

  /** 別の請求書か返還の請求書が同じ番号を持つか。番号は付けた後の版で変えないので、どの版でも照合できる。 */
  isNumberTaken(id: string, number: string): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${invoices} WHERE record_id != ${id} AND json_extract(snapshot_json, '$.number') = ${number})`,
    )
  }

  /** 予定があるときだけ、同じ主体でその回を照合する。 */
  private async prepareBilling(entity: InvoiceEntity, key: string) {
    const plan = entity.version.billing_plan

    if (!plan || entity.version.status === "discarded") {
      return []
    }

    const basis = entity.version.basis

    return new PrepareBillingPlanInvoice(this.c).execute({
      key,
      planId: plan.id,
      invoice: {
        id: entity.id,
        status: entity.version.status,
        number: entity.version.number ?? null,
        revisionOfPlan: plan.revision,
        line: plan.line,
        basis: basis
          ? {
              type: basis.type,
              id: basis.type === "order" ? basis.order_id : basis.contract_id,
            }
          : null,
        counterpartyId: entity.version.counterparty.id,
        issuedOn: entity.version.issued_on,
        dueOn: entity.version.due_on,
        priceBasis: entity.version.price_basis,
        amountMinor: entity.version.linesTotal,
      },
    })
  }

  /**
   * 版を一つ足す。`journal` は同じバッチで作る仕訳の下書き。作らない版では null。
   * 同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
   */
  async save(
    entity: InvoiceEntity,
    key: string,
    journal: ReturnType<InvoiceJournal["invoice"]> | null,
    contract?: ContractProof | null,
  ) {
    const db = this.c.env.DB
    const access = this.c.var.revisions.access
    const write = { destination: storage, key }
    const command = this.toRow(entity)
    const issuer = entity.checksReferences ? new IsTaxProfileVersionCurrent(this.c) : null
    const contractGuards: D1PreparedStatement[] = []

    if (contract) {
      contractGuards.push(contract.guard)

      if (contract.pricing.method === "fixed" || contract.pricing.method === "recurring") {
        const cycle =
          contract.pricing.method === "recurring"
            ? entity.version.billingCycle(contract.pricing.anchor, contract.pricing.interval)
            : null

        if (contract.pricing.method === "recurring" && !cycle) {
          return new ConflictError("invoice_contract_cycle_mismatch")
        }

        // 同一契約の有効な交付額を合算する。取消で枠を戻し、返還で再請求の枠は増やさない。
        const room = BigInt(contract.pricing.amount_minor) - entity.version.linesTotal

        const within = sql`(SELECT coalesce(sum(CASE WHEN json_extract(i.snapshot_json,'$.price_basis')=${entity.version.price_basis}
          THEN CASE WHEN json_extract(i.snapshot_json,'$.price_basis')='inclusive' THEN json_extract(i.snapshot_json,'$.total_minor') ELSE json_extract(i.snapshot_json,'$.tax_result.consideration_minor') END
          ELSE ${contract.pricing.amount_minor} END),0) FROM ${invoices} i
          WHERE json_extract(i.snapshot_json,'$.basis.contract_id')=${contract.id}
          ${cycle ? sql`AND json_extract(i.snapshot_json,'$.basis.period.ends_on')>=${cycle.from}` : sql``}
          ${cycle?.next ? sql`AND json_extract(i.snapshot_json,'$.basis.period.starts_on')<${cycle.next}` : sql``}
          AND i.record_id != ${entity.id}
          AND json_extract(i.snapshot_json,'$.status')='issued'
          AND i.revision=(SELECT max(revision) FROM ${invoices} WHERE record_id=i.record_id))<=${Number(room)}`

        if (!(await checkCondition(db, within))) {
          return new ConflictError("invoice_contract_amount_exceeded")
        }

        contractGuards.push(batchGuard(db, within))
      }
    }

    const billing = await this.prepareBilling(entity, key)

    if (billing instanceof ApplicationError) {
      return (
        (await replayRevision(db, access, {
          ...write,
          snapshot: JSON.stringify(command),
          cause: billing,
        })) ?? billing
      )
    }

    const prepared = journal?.reverses
      ? await new JournalDrafts(this.c).prepareReversal(
          { ...journal, reverses: journal.reverses, guardUnposted: true },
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
        ...(issuer ? [issuer.guard(entity.taxing.issuer.profile)] : []),
        ...contractGuards,
        revision.insert,
        ...revision.audit,
        ...billing,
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

      if (journal && "reverses" in journal && journal.reverses && /malformed JSON/i.test(message)) {
        return new ConflictError("journal_source_changed", undefined, { cause: error })
      }

      const failure = TRIGGER_FAILURES.find((code) => message.includes(code))

      if (failure) {
        return new ConflictError(failure, undefined, { cause: error })
      }

      if (
        issuer &&
        /malformed JSON/i.test(message) &&
        !(await issuer.execute(entity.taxing.issuer.profile))
      ) {
        return new ConflictError("invoice_issuer_outdated", undefined, { cause: error })
      }

      if (contract && /malformed JSON/i.test(message)) {
        return new ConflictError("invoice_contract_changed", undefined, { cause: error })
      }

      if (/constraint|catalog_revision_conflict/i.test(message)) {
        return new ConflictError("invoice_write_conflict", undefined, { cause: error })
      }

      throw error
    }
  }

  private toRow(entity: InvoiceEntity) {
    return {
      id: entity.version.id,
      expected_revision: entity.version.expected_revision,
      kind: entity.version.kind,
      number: entity.version.number,
      billing_plan: entity.version.billing_plan,
      original: entity.version.original,
      basis: entity.version.basis,
      counterparty: entity.version.counterparty,
      contact: entity.version.contact,
      issued_on: entity.version.issued_on,
      due_on: entity.version.due_on,
      price_basis: entity.version.price_basis,
      lines: entity.version.lines,
      note: entity.version.note,
      status: entity.version.status,
      change: entity.version.change,
      reason: entity.version.reason,
      issuer: entity.taxing.issuer,
      tax_result: entity.taxing.tax,
      total_minor: entity.taxing.tax.total_minor,
      prepared_by: entity.preparedBy,
      approval: entity.approval,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  /** 保存したJSONから版を組み立てる。合計は税額から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    if (row.total_minor !== row.tax_result.total_minor) {
      throw new Error("inconsistent invoice")
    }

    return new InvoiceEntity({
      version: new InvoiceChangeValue(
        omitKeys(row, ["issuer", "tax_result", "total_minor", "prepared_by", "approval"]),
      ),
      taxing: new InvoiceTaxingValue({ issuer: row.issuer, tax: row.tax_result }),
      preparedBy: row.prepared_by,
      approval: row.approval,
    })
  }
}
