import { ExpenseEvidenceAdapter } from "@open-base/core/accounting/expense/infrastructure/adapters/expense-evidence.adapter"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { expenseRevisions as expenses } from "@open-base/core/database/schema/accounting/expense/expenses"
import {
  expenseSnapshotSchema,
  type ExpenseCorrectedTarget,
  type ExpenseSnapshot,
  ExpenseEntity,
} from "@open-base/core/accounting/expense/domain/entities/expense.entity"
import { JournalDrafts } from "@open-base/core/accounting/journal/interface/operations/journal-drafts"
import type { ExpenseJournal } from "@open-base/core/accounting/expense/domain/services/expense-journal.service"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: expenses, target: "expense" }
const parse = (row: { snapshot_json: string }) =>
  expenseSnapshotSchema.parse(JSON.parse(row.snapshot_json))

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
    status?: ExpenseSnapshot["status"]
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

    const rows = await this.c.var.revisions.read<ExpenseSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(${field("$.payee.name")}), lower(${search})) > 0 OR ${field("$.payee.registration_number")} = ${search} OR instr(lower(${field("$.purpose")}), lower(${search})) > 0 OR instr(lower(coalesce(${field("$.note")}, '')), lower(${search})) > 0 OR EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.evidence') item WHERE instr(lower(json_extract(item.value, '$.file_name')), lower(${search})) > 0)`,
        scope: conditions.length ? and(...conditions) : undefined,
      },
      query,
    )

    return rows.map((row) => {
      const revision = row.revision

      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const parsed = expenseSnapshotSchema.parse({ ...snapshot, expected_revision: revision - 1 })

      return { ...row, approval_payload: ExpenseEntity.approvalPayloadOf(parsed) }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(expenses, {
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

  /** 取り消した経費を直して申請し直すときの、元の経費の最新の版。照合に使い、利用者には返さない。 */
  async findCorrected(id: string): Promise<ExpenseCorrectedTarget | null> {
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

    if (!row) {
      return null
    }

    const snapshot = parse(row)

    return {
      status: snapshot.status,
      claimant_account_id: snapshot.claimant.account_id,
      attachment_ids: snapshot.evidence.map((item) => item.attachment_id),
    }
  }

  /**
   * 課税期間の初日から支払った日までに、同じ取引先へ立て替えた他の経費の税込の合計。取り下げた経費と
   * 取り消した経費は数えない。登録の無い相手からの仕入の上限を数えるのに使う。
   */
  async priorFromPayee(counterpartyId: string, from: string, to: string, excluding: string) {
    const statement = toD1Statement(
      this.c.env.DB,
      sql`SELECT coalesce(sum(json_extract(current.snapshot_json, '$.total_minor')), 0) AS total
        FROM ${expenses} current
        WHERE json_extract(current.snapshot_json, '$.payee.counterparty.id') = ${counterpartyId}
          AND json_extract(current.snapshot_json, '$.spent_on') >= ${from}
          AND json_extract(current.snapshot_json, '$.spent_on') <= ${to}
          AND json_extract(current.snapshot_json, '$.status') NOT IN ('voided', 'discarded')
          AND current.record_id != ${excluding}
          AND current.revision = (SELECT max(other.revision) FROM ${expenses} other WHERE other.record_id = current.record_id)`,
    )

    const result = (
      await this.c.env.DB.batch<{ total: number }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.total ?? 0
  }

  /**
   * 版の追記と監査の文。triggerが同じ内容の証憑の
   * 二重の申請、承認した内容の変更、証憑の取り外し、本人の払い戻しの記録をデータベースでも拒否する。
   */
  private statements(entity: ExpenseEntity, key: string, evidence: readonly D1PreparedStatement[]) {
    const snapshot = entity.toSnapshot()
    const revision = snapshot.expected_revision + 1

    const columns = [
      expenses.recordId,
      expenses.revision,
      expenses.actorAccountId,
      expenses.requestId,
      expenses.idempotencyKey,
      expenses.recordedAt,
      expenses.snapshotJson,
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
      sql`INSERT INTO ${expenses} (${sql.join(columns, sql`, `)}) VALUES (${sql.join(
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

  /**
   * 版を一つ足し、証憑の添付を同時に紐付ける。`journal` は同じバッチで作る仕訳の下書き。
   * 下書きを作らない版では null。
   * 同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
   */
  async save(
    entity: ExpenseEntity,
    key: string,
    journal: ReturnType<ExpenseJournal["expense" | "reimbursement"]> | null,
  ) {
    const snapshot = entity.toSnapshot()
    const revision = snapshot.expected_revision + 1

    const evidence = await new ExpenseEvidenceAdapter(this.c).prepare(entity, journal !== null)

    if (evidence instanceof ApplicationError) {
      return evidence
    }

    const prepared = journal ? await new JournalDrafts(this.c).prepare(journal, key) : null

    if (prepared instanceof ApplicationError) {
      return prepared
    }

    try {
      await this.c.env.DB.batch([
        ...this.statements(entity, key, evidence),
        ...(prepared?.statements ?? []),
      ])

      return { id: snapshot.id, revision }
    } catch (error) {
      const replay = toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select({
            record_id: expenses.recordId,
            revision: expenses.revision,
            snapshot_json: expenses.snapshotJson,
          })
          .from(expenses)
          .where(
            and(
              eq(expenses.actorAccountId, this.c.var.revisions.access.accountId),
              eq(expenses.idempotencyKey, key),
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
        return new ConflictError("expense_evidence_invalid", undefined, { cause: error })
      }

      if (/constraint|catalog_revision_conflict/i.test(message)) {
        return new ConflictError("expense_write_conflict", undefined, { cause: error })
      }

      throw error
    }
  }
}
