import type { Context } from "@open-base/core/lib/database/execution-context"
import { systemOperationControls as controls } from "@open-base/core/database/schema/system/audit/operation-controls"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemAuditPageBoundaryValue } from "@open-base/core/system/audit/domain/values/system-audit-page-boundary.value"
import type { SystemAuditDisclosureValue } from "@open-base/core/system/audit/domain/values/system-audit-disclosure.value"
import { and, eq, sql } from "drizzle-orm"

type Props = Readonly<{
  disclosure: Readonly<{
    value: SystemAuditDisclosureValue
    assertions: ReadonlyArray<D1PreparedStatement>
  }>
  includeAuthority?: boolean
  requestId?: string
  principal?: string
  phase?: string
  reasonPresence?: string
  level?: string
  cursor: SystemAuditPageBoundaryValue | null
  limit: number
}>

/** 入口で許可した記録だけが残る要求も調査できる。完了や失敗は記録の有無だけを調べ、推測しない。 */
export class ReadOperationControls {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    if (
      props.disclosure.value.targetTypes !== null ||
      props.disclosure.value.redactedFields.length !== 0
    ) {
      return new Error("audit_disclosure_restricted")
    }

    const filters = and(
      props.requestId ? eq(controls.requestId, props.requestId) : undefined,
      props.principal ? eq(controls.principalKind, props.principal) : undefined,
      props.level ? eq(controls.level, props.level) : undefined,
      props.reasonPresence ? eq(controls.reasonPresence, props.reasonPresence) : undefined,
      props.phase === "unresolved"
        ? sql`phase='authorized' AND NOT EXISTS (
        SELECT 1 FROM ${controls} result WHERE result.request_id=${controls.requestId} AND result.phase IN ('completed','failed')
      )`
        : props.phase
          ? eq(controls.phase, props.phase)
          : undefined,
      props.cursor
        ? sql`(recorded_at,id)<(${props.cursor.occurredAtEpochMilliseconds},${props.cursor.eventId})`
        : undefined,
    )

    try {
      const batch = await this.c.env.DB.batch<Omit<typeof controls.$inferSelect, "targetJson">>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT id, request_id AS requestId, phase, operation, feature, level,
          principal_kind AS principalKind, actor_account_id AS actorAccountId, step_up AS stepUp,
          ${props.includeAuthority && props.requestId ? sql`authority_json` : sql`NULL`} AS authorityJson,
          approval, reason_code AS reasonCode, reason_presence AS reasonPresence, status, recorded_at AS recordedAt FROM ${controls}
          ${filters ? sql`WHERE ${filters}` : sql``} ORDER BY recorded_at DESC, id DESC LIMIT ${props.limit + 1}`,
        ),
        ...props.disclosure.assertions,
      ])

      if (
        !batch[0] ||
        batch.length !== props.disclosure.assertions.length + 1 ||
        batch.some((item) => !item.success)
      ) {
        return new Error("operation_control_unavailable")
      }

      const rows = batch[0].results
      const data = rows.slice(0, props.limit)
      const last = data.at(-1)

      return {
        data,
        next_cursor: rows.length > props.limit && last ? `${last.recordedAt}.${last.id}` : null,
      }
    } catch {
      return new Error("operation_control_unavailable")
    }
  }
}
