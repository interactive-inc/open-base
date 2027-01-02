import { prepareRevision } from "@open-base/core/lib/d1/prepare-revision"
import { replayRevision } from "@open-base/core/lib/d1/replay-revision"
import { ExpenseEvidenceAdapter } from "@open-base/core/expense/expense/infrastructure/adapters/expense-evidence.adapter"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { and, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { expenseRevisions as expenses } from "@open-base/core/database/schema/expense/expense"
import { z } from "zod"
import { ExpenseEntity } from "@open-base/core/expense/expense/domain/entities/expense.entity"
import { ExpenseChangeValue } from "@open-base/core/expense/expense/domain/values/expense-change.value"
import { ExpenseTaxingValue } from "@open-base/core/expense/expense/domain/values/expense-taxing.value"
import { JournalDrafts } from "@open-base/core/ledger/journal/interface/operations/journal-drafts"
import type { ExpenseJournal } from "@open-base/core/expense/expense/domain/services/expense-journal.service"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { ExpenseCapAdapter } from "@open-base/core/expense/expense/infrastructure/adapters/expense-cap.adapter"
import { ExpenseTaxAdapter } from "@open-base/core/expense/expense/infrastructure/adapters/expense-tax.adapter"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: expenses, target: "expense" }

const ratioSchema = z.strictObject({ numerator: z.number(), denominator: z.number() })

const approvalSchema = z
  .strictObject({
    application_number: z.number().int().positive().max(2147483647),
    expense_revision: z.number().int().min(1),
  })
  .nullable()

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  cap_order: z.number().int().positive().optional(),
  id: z.string(),
  expected_revision: z.number(),
  spent_on: z.string(),
  payee: z.strictObject({
    name: z.string(),
    registration_number: z.string().nullable(),
    counterparty: z
      .strictObject({ id: z.string(), revision: z.number(), name: z.string() })
      .nullable(),
  }),
  purpose: z.string(),
  account_code: z.string().nullable(),
  lines: z.array(
    z.strictObject({
      category: z.string(),
      amount_minor: z.number(),
      stated_tax_minor: z.number().nullable(),
      transitional: z.record(z.string(), z.string()).nullable(),
      project_id: z.string().optional(),
      organization_id: z.string().optional(),
    }),
  ),
  evidence: z.array(
    z.strictObject({
      attachment_id: z.string(),
      sha256: z.string(),
      file_name: z.string(),
      content_type: z.string(),
      byte_size: z.number(),
      form: z.enum(["electronic", "scan"]),
      received_on: z.string(),
    }),
  ),
  corrects: z.strictObject({ expense_id: z.string() }).nullable(),
  note: z.string().nullable(),
  status: z.enum(["draft", "approved", "reimbursed", "voided", "discarded"]),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({ type: z.literal("revised") }),
    z.strictObject({ type: z.literal("approved"), application_number: z.number() }),
    z.strictObject({
      type: z.literal("reimbursed"),
      reimbursed_on: z.string(),
      method: z.enum(["bank_transfer", "cash", "other"]),
      reference: z.string().nullable(),
    }),
    z.strictObject({ type: z.literal("voided"), application_number: z.number() }),
    z.strictObject({ type: z.literal("discarded") }),
  ]),
  reason: z.string(),
  claimant: z.strictObject({
    account_id: z.string().min(1).max(100),
    employee_id: z.string().min(1).max(100),
  }),
  inputs: z.array(
    z.strictObject({ attached_on: z.iso.date(), input_days: z.number().int().min(0) }),
  ),
  supplier: z.strictObject({
    status: z.enum(["registered", "unregistered"]),
    registration_number: z.string().nullable(),
    basis: z.enum(["profile", "receipt"]),
    profile: z.strictObject({ id: z.string(), revision: z.number() }).nullable(),
  }),
  tax_result: z.strictObject({
    currency: z.literal("JPY"),
    price_basis: z.literal("inclusive"),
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
  deductions: z.array(
    z.strictObject({
      group: z.number(),
      rule_version: z.string(),
      cap_version: z.string().nullable(),
      reason: z.enum(["registered", "unregistered", "records_missing", "not_taxable"]),
      portions: z.array(z.strictObject({ inclusive_minor: z.number(), ratio: ratioSchema })),
    }),
  ),
  tax_period: z
    .strictObject({
      year_starts_on: z.string().optional(),
      starts_on: z.string(),
      prior_inclusive_minor: z.number(),
    })
    .nullable(),
  total_minor: z.number(),
  prepared_by: z.string().min(1).max(100),
  approval: approvalSchema,
  voiding: approvalSchema,
})

/** データベースのtriggerが拒否した理由。保存の時の競合で、事前の確認をすり抜けたものを返す。 */
const TRIGGER_FAILURES = [
  "expense_final",
  "expense_content_changed",
  "expense_claimant_only",
  "expense_self_settlement",
  "expense_evidence_removed",
  "expense_evidence_invalid",
  "expense_amount_mismatch",
  "expense_receipt_claimed",
  "expense_correction_invalid",
  "journal_source_taken",
  "journal_account_invalid",
] as const

/**
 * 経費と証憑の検索。電子帳簿保存法の検索の項目にあたる支払った日、金額（税込）、取引先の範囲を組み合わせ、
 * 立て替えた従業員、状態、スキャナ保存の証憑の受け取りから入力までの日数でも絞る。
 */
type ExpenseQuery = CatalogQuery &
  Readonly<{
    from?: string
    to?: string
    min_minor?: number
    max_minor?: number
    counterparty_id?: string
    employee_id?: string
    status?: "draft" | "approved" | "reimbursed" | "voided" | "discarded"
    scan_input_over?: number
  }>

/** 最新の版。記録ごとに最も大きい版を選ぶ。 */
const latestRevision = (record: SQL) =>
  sql`(SELECT max(${expenses.revision}) FROM ${expenses} WHERE ${expenses.recordId} = ${record})`

export class ExpenseRepository {
  constructor(private readonly c: Context) {}

  /**
   * 検索語は支払先の名称と登録番号、用途、備考、証憑の名前に一致させる。`owner` を渡すと、その人が
   * 立て替えた経費だけを返す。下書きと承認した経費には申請に回す本文を付ける。
   */
  async list(query: ExpenseQuery, owner: string | null) {
    const field = (path: string) => sql`json_extract(current.snapshot_json, ${path})`

    const conditions: SQL[] = [
      ...(owner === null ? [] : [sql`${field("$.claimant.account_id")} = ${owner}`]),
      ...(query.from === undefined ? [] : [sql`${field("$.spent_on")} >= ${query.from}`]),
      ...(query.to === undefined ? [] : [sql`${field("$.spent_on")} <= ${query.to}`]),
      ...(query.min_minor === undefined
        ? []
        : [sql`${field("$.total_minor")} >= ${query.min_minor}`]),
      ...(query.max_minor === undefined
        ? []
        : [sql`${field("$.total_minor")} <= ${query.max_minor}`]),
      ...(query.counterparty_id === undefined
        ? []
        : [sql`${field("$.payee.counterparty.id")} = ${query.counterparty_id}`]),
      ...(query.employee_id === undefined
        ? []
        : [sql`${field("$.claimant.employee_id")} = ${query.employee_id}`]),
      ...(query.status === undefined ? [] : [sql`${field("$.status")} = ${query.status}`]),
      ...(query.scan_input_over === undefined
        ? []
        : [
            sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.evidence') item JOIN json_each(current.snapshot_json, '$.inputs') input ON input.key = item.key WHERE json_extract(item.value, '$.form') = 'scan' AND json_extract(input.value, '$.input_days') > ${query.scan_input_over})`,
          ]),
    ]

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(${field("$.payee.name")}), lower(${search})) > 0 OR ${field("$.payee.registration_number")} = ${search} OR instr(lower(${field("$.purpose")}), lower(${search})) > 0 OR instr(lower(coalesce(${field("$.note")}, '')), lower(${search})) > 0 OR EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.evidence') item WHERE instr(lower(json_extract(item.value, '$.file_name')), lower(${search})) > 0)`,
        scope: conditions.length ? and(...conditions) : undefined,
      },
      query,
    )

    const restored = rows.map((row) => {
      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const expense = this.restore({ ...snapshot, expected_revision: row.revision - 1 })

      return { row, expense, target: query.history ? null : this.targetOf(expense) }
    })

    const cap = new ExpenseCapAdapter(this.c)

    const totals = await cap.totals(
      restored.flatMap((entry) => (entry.target ? [entry.target] : [])),
    )

    const restricted = await cap.restricted(
      owner,
      restored.flatMap((entry) =>
        entry.row.tax_period && entry.row.payee.counterparty
          ? [entry.row.payee.counterparty.id]
          : [],
      ),
    )

    return restored.map((entry) => {
      const review = query.history ? null : this.review(entry.expense, totals.get(entry.expense.id))
      const stale = entry.expense.version.isDraft && review?.state === "changed"

      return {
        ...omitKeys(entry.row, ["cap_order"]),
        ...this.disclosure(entry.row, restricted, review),
        approval_payload: stale ? null : entry.expense.approvalPayload,
      }
    })
  }

  private disclosure(
    row: Pick<z.infer<typeof rowSchema>, "tax_period" | "payee">,
    restricted: Set<string>,
    review: ReturnType<ExpenseRepository["review"]>,
  ) {
    if (row.tax_period && row.payee.counterparty && restricted.has(row.payee.counterparty.id)) {
      return {
        tax_period: { ...row.tax_period, prior_inclusive_minor: null },
        deductions: [],
        deduction_review: review ? { state: "restricted", deductions: null } : null,
      }
    }

    return { deduction_review: review }
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(expenses, {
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

  /** 指定した版を読む。無ければ null。 */
  async find(id: string, revision: number) {
    return this.c.var.revisions.snapshot(expenses, { id, revision }, (value) => this.restore(value))
  }

  /** 取り消した経費を直して申請し直すときの、元の経費の最新の版。照合に使い、利用者には返さない。 */
  async findCorrected(id: string) {
    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ snapshot_json: expenses.snapshotJson })
        .from(expenses)
        .where(and(eq(expenses.recordId, id), eq(expenses.revision, latestRevision(sql`${id}`)))),
    )

    const found = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = found?.results[0]

    return row ? this.parse(row) : null
  }

  private targetOf(entity: ExpenseEntity) {
    const period = entity.taxing.tax_period
    const supplier = entity.version.payee.counterparty

    if (
      !period ||
      !supplier ||
      entity.version.status === "voided" ||
      entity.version.status === "discarded"
    ) {
      return null
    }

    return {
      id: entity.id,
      supplier: supplier.id,
      from: period.year_starts_on ?? period.starts_on,
      to: entity.version.spent_on,
    }
  }

  /** 保存した版を変更せず、遡及入力・訂正・取消を反映した割合を示す。 */
  private review(entity: ExpenseEntity, total: number | undefined) {
    const period = entity.taxing.tax_period

    if (!period || entity.version.status === "voided" || entity.version.status === "discarded") {
      return null
    }

    if (total === undefined) {
      return { state: "unidentified", deductions: null }
    }

    if (period.prior_inclusive_minor === total) {
      return { state: "current", deductions: entity.taxing.deductions }
    }

    const deductions = ExpenseTaxAdapter.deductionsOf(
      entity.version,
      entity.taxing.supplier,
      entity.taxing.tax.groups,
      { ...period, prior_inclusive_minor: total },
    )

    return {
      state: "changed",
      deductions: deductions instanceof ApplicationError ? null : deductions,
    }
  }

  /**
   * 版を一つ足し、証憑の添付を同時に紐付ける。`journal` は同じバッチで作る仕訳の下書き。
   * 下書きを作らない版では null。
   * 同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
   */
  async save(
    entity: ExpenseEntity,
    key: string,
    journal: ReturnType<ExpenseJournal["expense" | "reimbursement" | "reversal"]> | null,
    inputTax: Parameters<JournalDrafts["prepare"]>[2] = null,
  ) {
    const evidence = await new ExpenseEvidenceAdapter(this.c).prepare(entity, journal !== null)

    if (evidence instanceof ApplicationError) {
      return evidence
    }

    const db = this.c.env.DB
    const access = this.c.var.revisions.access
    const write = { destination: storage, key }
    const cap = new ExpenseCapAdapter(this.c)
    const ordinal = entity.version.expected_revision === 0 ? await cap.nextOrder() : undefined

    if (ordinal instanceof ApplicationError) {
      return ordinal
    }

    const command = { ...this.toRow(entity), cap_order: ordinal }

    const prepared =
      journal && "reverses" in journal
        ? await new JournalDrafts(this.c).prepareReversal({ ...journal, guardUnposted: true }, key)
        : journal
          ? await new JournalDrafts(this.c).prepare(journal, key, inputTax)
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

    const target =
      entity.version.isDraft || entity.version.status === "approved" ? this.targetOf(entity) : null

    const period = entity.taxing.tax_period

    try {
      await db.batch([
        ...access.guards,
        ...(period && target ? [cap.guard(target, period.prior_inclusive_minor)] : []),
        ...evidence,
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
        same: async (prior) => sameJson(this.parse(prior).version, entity.version),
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
        period &&
        target &&
        /malformed JSON/i.test(message) &&
        (await cap.prior(target)) !== period.prior_inclusive_minor
      ) {
        return new ConflictError("expense_tax_period_conflict", undefined, { cause: error })
      }

      if (evidence.length && /malformed JSON|integer overflow/i.test(message)) {
        return new ConflictError("expense_evidence_invalid", undefined, { cause: error })
      }

      if (/constraint|catalog_revision_conflict/i.test(message)) {
        return new ConflictError("expense_write_conflict", undefined, { cause: error })
      }

      throw error
    }
  }

  private toRow(entity: ExpenseEntity) {
    return {
      id: entity.version.id,
      expected_revision: entity.version.expected_revision,
      spent_on: entity.version.spent_on,
      payee: entity.version.payee,
      purpose: entity.version.purpose,
      account_code: entity.version.account_code,
      lines: entity.version.lines,
      evidence: entity.version.evidence,
      corrects: entity.version.corrects,
      note: entity.version.note,
      status: entity.version.status,
      change: entity.version.change,
      reason: entity.version.reason,
      claimant: entity.claimant,
      inputs: entity.inputs,
      supplier: entity.taxing.supplier,
      tax_result: entity.taxing.tax,
      deductions: entity.taxing.deductions,
      tax_period: entity.taxing.tax_period,
      total_minor: entity.version.totalMinor,
      prepared_by: entity.preparedBy,
      approval: entity.approval,
      voiding: entity.voiding,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  /** 保存したJSONから版を組み立てる。合計と入力の記録の件数は版から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    const command = new ExpenseChangeValue({
      id: row.id,
      expected_revision: row.expected_revision,
      spent_on: row.spent_on,
      payee: row.payee,
      purpose: row.purpose,
      account_code: row.account_code,
      lines: row.lines,
      evidence: row.evidence,
      corrects: row.corrects,
      note: row.note,
      status: row.status,
      change: row.change,
      reason: row.reason,
    })

    if (
      row.total_minor !== command.totalMinor ||
      row.total_minor !== row.tax_result.total_minor ||
      row.inputs.length !== command.evidence.length
    ) {
      throw new Error("inconsistent expense")
    }

    return new ExpenseEntity({
      version: command,
      claimant: row.claimant,
      inputs: row.inputs,
      taxing: new ExpenseTaxingValue({
        supplier: row.supplier,
        tax: row.tax_result,
        deductions: row.deductions,
        tax_period: row.tax_period,
      }),
      preparedBy: row.prepared_by,
      approval: row.approval,
      voiding: row.voiding,
      addedEvidence: [],
      reusedAttachmentIds: new Set(),
    })
  }
}
