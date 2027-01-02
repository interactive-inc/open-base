import { sql } from "drizzle-orm"
import { routineDefinitions, routineRuns } from "@open-base/core/database/schema/work/routine"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { WorkStatisticsService } from "@open-base/core/work/routine/domain/services/work-statistics.service"
import type { RoutineAccess } from "@open-base/core/work/routine/infrastructure/repositories/routine-access"

type Props = Readonly<{
  access: RoutineAccess
  since: string
  until: string
  slug?: string | undefined
}>

type Count = Readonly<{
  workId: string
  slug: string
  accountId: string
  viaAgentId: string | null
  principalKind: string | null
  outcome: string
  day: string
  count: number
}>

type Statistics = {
  definition_id: string
  slug: string
  reporter_account_id: string
  agent_id: string | null
  executor_kind: "human" | "agent" | "unknown"
  succeeded: number
  failed: number
  needs_review: number
  total: number
}

/** 受領した訂正を反映した後の開始日時で、報告者ごとの実行結果を集計する。 */
export class ReadRoutineStatistics {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const db = this.c.env.DB

    // 期間外の訂正も元の実行を置き換える。枝分かれしたら末端の中から受領時刻、ID の降順で一件選ぶ。
    const statement = toD1Statement(
      db,
      sql`
      WITH RECURSIVE runs AS MATERIALIZED (
        SELECT r.reporter_account_id, r.id, r.definition_id, r.agent_id, r.received_at, d.slug,
          json_extract(r.snapshot_json, '$.corrects_id') AS prior,
          json_extract(r.snapshot_json, '$.started_at') AS started,
          json_extract(r.snapshot_json, '$.outcome') AS outcome
        FROM ${routineRuns} r JOIN ${routineDefinitions} d
          ON d.id = r.definition_id AND d.revision = r.definition_revision
        ${props.slug === undefined ? sql`` : sql`WHERE d.slug = ${props.slug}`}
      ), chains AS (
        SELECT runs.*, id AS root_id FROM runs WHERE prior IS NULL
        UNION ALL
        SELECT child.*, parent.root_id FROM chains parent JOIN runs child
          ON child.reporter_account_id = parent.reporter_account_id
          AND child.definition_id = parent.definition_id AND child.prior = parent.id
      ), replaced AS (
        SELECT DISTINCT reporter_account_id, definition_id, prior FROM runs WHERE prior IS NOT NULL
      ), ranked AS (
        SELECT c.*, row_number() OVER (
          PARTITION BY c.reporter_account_id, c.definition_id, c.root_id
          ORDER BY c.received_at DESC, c.id DESC
        ) AS position
        FROM chains c LEFT JOIN replaced p ON p.reporter_account_id = c.reporter_account_id
          AND p.definition_id = c.definition_id AND p.prior = c.id
        WHERE p.prior IS NULL
      )
      SELECT r.definition_id AS workId, r.slug, r.reporter_account_id AS accountId,
        r.agent_id AS viaAgentId, principal.kind AS principalKind, substr(r.started,1,10) AS day,
        r.outcome, count(*) AS count
      FROM ranked r LEFT JOIN system_principals principal ON principal.account_id = r.reporter_account_id
      WHERE r.position = 1 AND r.started >= ${props.since} AND r.started < ${props.until}
      GROUP BY r.slug, r.definition_id, r.reporter_account_id, r.agent_id, day, r.outcome
      ORDER BY r.slug, r.definition_id, r.reporter_account_id, r.agent_id
    `,
    )

    const result = (await db.batch<Count>([statement, ...props.access.guards]))[0]

    if (!result?.success) {
      throw new Error("routine_statistics_unavailable")
    }

    const slugs = new Map<string, string>()
    const humans = new Set<string>()

    for (const source of result.results) {
      slugs.set(source.workId, source.slug)

      if (source.principalKind === "human") {
        humans.add(source.accountId)
      }
    }

    // この台帳の agent_id は機械による報告の証拠。AI 補助の自己申告から代理関係や所有者を推定しない。
    const counts = new WorkStatisticsService({
      counted: result.results.map((source) => ({ ...source, snapshotKind: null })),
      accountOf: (id) => (humans.has(id) ? { kind: "human", ownerAccountId: null } : null),
    }).count()

    const totals = { succeeded: 0, failed: 0, needs_review: 0, total: 0 }
    const groups = new Map<string, Statistics>()

    for (const row of counts.rows) {
      const key = JSON.stringify([row.workId, row.accountId, row.viaAgentId])
      const slug = slugs.get(row.workId)

      if (
        !slug ||
        (row.outcome !== "succeeded" && row.outcome !== "failed" && row.outcome !== "needs_review")
      ) {
        throw new Error("invalid_routine_statistics")
      }

      const group: Statistics = groups.get(key) ?? {
        definition_id: row.workId,
        slug,
        reporter_account_id: row.accountId,
        agent_id: row.viaAgentId,
        executor_kind:
          row.viaAgentId !== null ? "agent" : row.executorKind === "human" ? "human" : "unknown",
        succeeded: 0,
        failed: 0,
        needs_review: 0,
        total: 0,
      }

      group[row.outcome] += row.count
      group.total += row.count
      totals[row.outcome] += row.count
      totals.total += row.count
      groups.set(key, group)
    }

    return { since: props.since, until: props.until, totals, data: [...groups.values()] }
  }
}
