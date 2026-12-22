import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { budgetRevisions as budgets } from "@open-base/core/database/schema/accounting/budget/budgets"
import {
  budgetSnapshotSchema,
  type BudgetSnapshot,
  BudgetEntity,
} from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import { type BudgetScope } from "@open-base/core/accounting/budget/lib/budget-scope-rules"
import { type BudgetFiscalYear } from "@open-base/core/accounting/budget/lib/budget-fiscal-year-rules"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: budgets, target: "budget" }
const parse = (row: { snapshot_json: string }) =>
  budgetSnapshotSchema.parse(JSON.parse(row.snapshot_json))

type BudgetQuery = CatalogQuery &
  Readonly<{
    status?: BudgetSnapshot["status"]
    scope?: BudgetScope["kind"]
    organization_id?: string
    /** その月を年度に含む予算に絞る。 */
    month?: string
  }>

/** 予算の一つの版と版の番号。 */
type BudgetRevision = Readonly<{ revision: number; snapshot: BudgetSnapshot }>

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

    const rows = await this.c.var.revisions.read<BudgetSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.title')), lower(${search})) > 0`,
        scope: conditions.length ? sql.join(conditions, sql` AND `) : undefined,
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

      const parsed = budgetSnapshotSchema.parse({ ...snapshot, expected_revision: revision - 1 })

      return { ...row, approval_payload: BudgetEntity.approvalPayloadOf(parsed) }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(budgets, {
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

  /** 同じ組織の単位で年度が重なり、取り消していない予算の最新の版。重複の照合に使い、利用者には返さない。 */
  async findOverlapping(scope: BudgetScope, year: BudgetFiscalYear): Promise<BudgetSnapshot[]> {
    const latest = alias(budgets, "latest")
    const organization = scope.kind === "organization" ? scope.organization_id : null

    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ snapshot_json: budgets.snapshotJson })
        .from(budgets)
        .where(
          and(
            sql`json_extract(${budgets.snapshotJson}, '$.scope.kind') = ${scope.kind}`,
            sql`json_extract(${budgets.snapshotJson}, '$.scope.organization_id') IS ${organization}`,
            sql`json_extract(${budgets.snapshotJson}, '$.fiscal_year.starts_month') <= ${year.ends_month}`,
            sql`json_extract(${budgets.snapshotJson}, '$.fiscal_year.ends_month') >= ${year.starts_month}`,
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

    return result.results.map(parse)
  }

  /** 最新の版と、指定した版（省略すると最後に確定した版）。予実の比較に使う。 */
  async find(
    id: string,
    revision: number | undefined,
  ): Promise<Readonly<{ latest: BudgetRevision; chosen: BudgetRevision | null }> | null> {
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

    return {
      latest: { revision: latest.revision, snapshot: parse(latest) },
      chosen: chosen ? { revision: chosen.revision, snapshot: parse(chosen) } : null,
    }
  }

  save(budget: BudgetEntity, key: string, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.save(storage, {
      command: budget.toSnapshot(),
      key,
      references,
    })
  }

  /**
   * 予算を全ての版ごと消し、消したことを同じバッチで監査に残す。確定の版が一つでもある予算は、triggerが削除を拒否する。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }
}
