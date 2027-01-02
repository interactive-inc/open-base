import { AgentHeartbeatPolicyValue } from "@open-base/core/access/identity/domain/values/agent-heartbeat-policy.value"
import { routineDefinitions, routineHeartbeats } from "@open-base/core/database/schema/work/routine"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RoutineAccess } from "@open-base/core/work/routine/infrastructure/repositories/routine-access"
import { sql } from "drizzle-orm"

type Props = Readonly<{ access: RoutineAccess; slug?: string; limit: number; offset: number }>
type Row = Readonly<{
  definition_id: string
  definition_revision: number
  slug: string
  owner_employee_id: string
  agent_id: string
  host_id: string
  config_revision: string | null
  instance_id: string | null
  sequence: number | null
  state: string | null
  last_heartbeat_at: string | null
  next_report_at: string | null
  applied_revision: string | null
  stopped_at: string | null
}>

const policy = new AgentHeartbeatPolicyValue({
  scheduledGraceMs: 300000,
  minimumWindowMs: 90000,
  intervals: 2,
  heartbeatGraceMs: 60000,
})

/** 有効な監視対象だけを返す。報告が一度もない定義も一覧に残す。 */
export class ReadRoutineHeartbeats {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const db = this.c.env.DB

    const page = await db.batch<Row>([
      toD1Statement(
        db,
        sql`
        SELECT d.id AS definition_id,d.revision AS definition_revision,d.slug,d.owner_employee_id,d.agent_id,
          json_extract(d.snapshot_json,'$.monitor.host_id') AS host_id,
          json_extract(d.snapshot_json,'$.monitor.config_revision') AS config_revision,
          h.id AS instance_id,h.sequence,h.state,h.last_heartbeat_at,h.next_report_at,h.applied_revision,h.stopped_at
        FROM ${routineDefinitions} d LEFT JOIN ${routineHeartbeats} h
        ON h.definition_id = d.id AND h.definition_revision = d.revision AND h.agent_id = d.agent_id
          AND h.host_id = json_extract(d.snapshot_json,'$.monitor.host_id')
        WHERE d.status = 'active' AND d.agent_id IS NOT NULL AND json_extract(d.snapshot_json,'$.monitor.host_id') IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM ${routineDefinitions} newer WHERE newer.slug=d.slug AND newer.revision>d.revision)
          ${props.slug === undefined ? sql.empty() : sql`AND d.slug = ${props.slug}`}
        ORDER BY d.slug,h.id LIMIT ${props.limit} OFFSET ${props.offset}`,
      ),
      ...props.access.guards,
    ])

    return page[0]!.results.map((row) => {
      const presence =
        row.next_report_at === null
          ? null
          : policy.evaluate(
              { nextReportAt: row.next_report_at, stoppedAt: row.stopped_at },
              props.access.now,
            )

      return {
        ...row,
        alive_until: presence?.aliveUntil.toISOString() ?? null,
        is_alive: presence?.isAlive ?? null,
        config_applied:
          row.config_revision === null || row.instance_id === null
            ? null
            : AgentHeartbeatPolicyValue.isApplied({
                hostId: row.host_id,
                expectedRevision: row.config_revision,
                latest: {
                  hostId: row.host_id,
                  succeeded: row.applied_revision !== null,
                  revision: row.applied_revision,
                },
              }),
      }
    })
  }
}
