import { routineDefinitions, routineHeartbeats } from "@open-base/core/database/schema/work/routine"
import { agentHeartbeats } from "@open-base/core/database/statements/access/identity/agent-heartbeat"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ConflictError, ForbiddenError, UnprocessableError } from "@open-base/core/lib/errors"
import type { RoutineAccess } from "@open-base/core/work/routine/infrastructure/repositories/routine-access"
import { sql } from "drizzle-orm"
import { z } from "zod"

const report = z.strictObject({
  definition_id: z.uuid().lowercase(),
  definition_revision: z.number().int().positive().max(2147483647),
  host_id: z.uuid().lowercase(),
  instance_id: z.uuid().lowercase(),
  sequence: z.number().int().positive(),
  state: z.enum(["starting", "ready", "degraded", "stopped"]),
  applied_revision: z.uuid().lowercase().nullable(),
})

/** 現在の担当が登録済みの端末で受けた報告だけを、実行ごとに上書きする。 */
export class RoutineHeartbeatRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async record(access: RoutineAccess, input: z.input<typeof report>) {
    if (!access.machine) {
      return new ForbiddenError("agent_credentials_required")
    }

    const parsed = report.safeParse(input)

    if (!parsed.success) {
      return new UnprocessableError("invalid_heartbeat")
    }

    const value = parsed.data
    const db = this.c.env.DB
    const h = routineHeartbeats
    const now = access.now.toISOString()

    const target = sql`FROM ${routineDefinitions} d
      JOIN system_principals p ON p.id = d.agent_id
      JOIN system_accounts a ON a.id = p.account_id
      WHERE d.id = ${value.definition_id} AND d.revision = ${value.definition_revision}
      AND d.status = 'active' AND p.kind = 'agent' AND a.id = ${access.accountId} AND a.status = 'active'
      AND json_extract(d.snapshot_json, '$.monitor.host_id') = ${value.host_id}
      AND NOT EXISTS (SELECT 1 FROM ${routineDefinitions} later WHERE later.slug = d.slug AND later.revision > d.revision)`

    const registration = await toD1Statement(
      db,
      sql`
      SELECT d.agent_id, json_extract(d.snapshot_json, '$.monitor.interval_seconds') AS seconds ${target}
    `,
    ).first<{ agent_id: string; seconds: number }>()

    if (
      !registration ||
      !Number.isSafeInteger(registration.seconds) ||
      registration.seconds < 1 ||
      registration.seconds > 3600
    ) {
      return new ForbiddenError("agent_assignment_required")
    }

    const next = new Date(access.now.getTime() + registration.seconds * 1000).toISOString()

    // INSERT SELECT の列順は routine_heartbeats に合わせる。後から届いた小さい番号で状態を戻さない。
    const write = this.c.var.database
      .insert(h)
      .select(sql`
      SELECT ${value.instance_id},d.agent_id,d.id,d.revision,${value.host_id},${value.sequence},
      ${value.state},${value.applied_revision},${now},${next},${value.state === "stopped" ? now : null}
      ${target} AND d.agent_id = ${registration.agent_id}
    `)
      .onConflictDoUpdate(
        agentHeartbeats.conflict({
          table: h,
          agentId: registration.agent_id,
          additional: { sequence: h.sequence, appliedRevision: h.appliedRevision },
          condition: sql`${h.definitionId} = excluded.definition_id AND ${h.definitionRevision} = excluded.definition_revision
        AND ${h.hostId} = excluded.host_id AND ${h.stoppedAt} IS NULL AND ${h.sequence} < excluded.sequence`,
        }),
      )

    // 同じ番号と内容の再送なら、期限を延ばさずに最初の受領時刻を返す。
    const result = await db.batch<{
      instance_id: string
      sequence: number
      last_heartbeat_at: string
      next_report_at: string
      stopped_at: string | null
    }>([
      toD1Statement(db, write),
      toD1Statement(
        db,
        sql`
        SELECT id AS instance_id, sequence, last_heartbeat_at, next_report_at, stopped_at
        FROM ${h} WHERE id = ${value.instance_id} AND agent_id = ${registration.agent_id}
        AND definition_id = ${value.definition_id} AND definition_revision = ${value.definition_revision}
        AND host_id = ${value.host_id} AND sequence = ${value.sequence}
        AND state = ${value.state} AND applied_revision IS ${value.applied_revision}
        AND EXISTS (SELECT 1 ${target})`,
      ),
      ...access.guards,
    ])

    return result[1]?.results[0] ?? new ConflictError("heartbeat_conflict")
  }
}
