import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { budgetRevisions as budgets } from "@open-base/core/database/schema/accounting/budget"
import { z } from "zod"
import { BudgetEntity } from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import { BudgetChangeValue } from "@open-base/core/accounting/budget/domain/values/budget-change.value"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: budgets, target: "budget" }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  title: z.string(),
  fiscal_year: z.strictObject({ starts_month: z.string(), ends_month: z.string() }),
  scope: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("company") }),
    z.strictObject({ kind: z.literal("organization"), organization_id: z.string() }),
  ]),
  lines: z.array(
    z.strictObject({ account_id: z.string(), month: z.string(), amount_yen: z.number() }),
  ),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({ type: z.literal("confirmed"), application_number: z.number() }),
    z.strictObject({ type: z.literal("cancelled") }),
  ]),
  status: z.enum(["draft", "confirmed", "cancelled"]),
  drafted_by: z.uuid(),
  total_yen: z.number(),
  confirmation: z
    .strictObject({
      revision: z.number().int().positive(),
      application_number: z.number().int().positive(),
      organization_unit: z
        .strictObject({
          id: z.string(),
          period_id: z.string(),
          period_revision: z.number(),
          code: z.string(),
          name: z.string(),
          organization_revision: z.number(),
          as_of: z.iso.date(),
        })
        .nullable(),
    })
    .nullable(),
  reason: z.string().optional(),
})

type BudgetQuery = CatalogQuery &
  Readonly<{
    status?: "draft" | "confirmed" | "cancelled"
    scope?: "company" | "organization"
    organization_id?: string
    /** その月を年度に含む予算に絞る。 */
    month?: string
  }>

export class BudgetRepository {
  constructor(private readonly c: Context) {}

  /** 検索語は題名に一致させる。下書きの版には、承認に回す本文を付ける。 */
  async list(query: BudgetQuery) {
    const conditions: SQL[] = []

    if (query.status !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json, '$.status') = ${query.status}`)
    }

    if (query.scope !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json, '$.scope.kind') = ${query.scope}`)
    }

    if (query.organization_id !== undefined) {
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.scope.organization_id') = ${query.organization_id}`,
      )
    }

    if (query.month !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json, '$.fiscal_year.starts_month') <= ${query.month}
        AND json_extract(current.snapshot_json, '$.fiscal_year.ends_month') >= ${query.month}`)
    }

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.title')), lower(${search})) > 0`,
        scope: conditions.length ? sql.join(conditions, sql` AND `) : undefined,
      },
      query,
    )

    return rows.map((row) => {
      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const budget = this.restore({ ...snapshot, expected_revision: row.revision - 1 })

      return { ...row, approval_payload: budget.approvalPayload }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(budgets, {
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

  /** 送られた版と同じ組織の単位で年度が重なり、取り消していない予算の最新の版。利用者には返さない。 */
  async findOverlapping(command: BudgetChangeValue) {
    const latest = alias(budgets, "latest")

    const organization =
      command.scope.kind === "organization" ? command.scope.organization_id : null

    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ snapshot_json: budgets.snapshotJson })
        .from(budgets)
        .where(
          and(
            sql`json_extract(${budgets.snapshotJson}, '$.scope.kind') = ${command.scope.kind}`,
            sql`json_extract(${budgets.snapshotJson}, '$.scope.organization_id') IS ${organization}`,
            sql`json_extract(${budgets.snapshotJson}, '$.fiscal_year.starts_month') <= ${command.fiscal_year.ends_month}`,
            sql`json_extract(${budgets.snapshotJson}, '$.fiscal_year.ends_month') >= ${command.fiscal_year.starts_month}`,
            sql`json_extract(${budgets.snapshotJson}, '$.status') != ${"cancelled"}`,
            eq(
              budgets.revision,
              new QueryBuilder()
                .select({ revision: sql<number>`max(${latest.revision})` })
                .from(latest)
                .where(eq(latest.recordId, budgets.recordId)),
            ),
          ),
        ),
    )

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("budget_read_unavailable")
    }

    return result.results.map((row) => this.parse(row))
  }

  /** 最新の版と、指定した版（省略すると最後に確定した版）。予実の比較に使う。 */
  async find(id: string, revision: number | undefined) {
    const read = (chosen: SQL | undefined) =>
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select({ revision: budgets.revision, snapshot_json: budgets.snapshotJson })
          .from(budgets)
          .where(and(eq(budgets.recordId, id), chosen))
          .orderBy(desc(budgets.revision))
          .limit(1),
      )

    const confirmed = sql`${budgets.revision} = (
      SELECT json_extract(head.snapshot_json, '$.confirmation.revision') FROM ${budgets} head
      WHERE head.record_id = ${id} ORDER BY head.revision DESC LIMIT 1
    )`

    const batch2 = await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
      read(undefined),
      read(revision === undefined ? confirmed : eq(budgets.revision, revision)),
      ...this.c.var.revisions.access.guards,
    ])

    const head = batch2[0]
    const picked = batch2[1]
    const latest = head?.results[0]

    if (!latest) {
      return null
    }

    const chosen = picked?.results[0]

    return { latest: this.parse(latest), chosen: chosen ? this.parse(chosen) : null }
  }

  save(budget: BudgetEntity, key: string, accountGuard?: D1PreparedStatement) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(budget),
      key,
      references: accountGuard ? [accountGuard] : [],
    })
  }

  /**
   * 予算を全ての版ごと消し、消したことを同じバッチで監査に残す。確定の版が一つでもある予算は、triggerが削除を拒否する。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  private toRow(budget: BudgetEntity): z.infer<typeof rowSchema> {
    return {
      id: budget.id,
      expected_revision: budget.version.expected_revision,
      title: budget.version.title,
      fiscal_year: budget.version.fiscal_year,
      scope: budget.version.scope,
      lines: budget.version.lines,
      change: budget.version.change,
      status: budget.status,
      drafted_by: budget.draftedBy,
      total_yen: budget.totalYen,
      confirmation: budget.confirmation,
      reason: budget.version.reason,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  /** 保存したJSONから予算の版を組み立てる。状態と合計は版から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    const budget = new BudgetEntity({
      version: new BudgetChangeValue(
        omitKeys(row, ["status", "drafted_by", "total_yen", "confirmation"]),
      ),
      draftedBy: row.drafted_by,
      confirmation: row.confirmation,
    })

    if (budget.status !== row.status || budget.totalYen !== row.total_yen) {
      throw new Error("inconsistent budget")
    }

    return budget
  }
}
