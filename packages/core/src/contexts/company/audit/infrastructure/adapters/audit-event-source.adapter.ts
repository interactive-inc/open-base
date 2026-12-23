import type { AuditEventFiltersValue } from "@open-base/core/company/audit/domain/values/audit-event-filters.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { type SQL, sql } from "drizzle-orm"

type Position = Readonly<{
  direction: "next" | "previous"
  createdAt: number
  id: number
}>

/**
 * 監査イベントの読取り元。公開する識別子は event_id であり、主キーの id は UUID である。
 * 一覧の keyset と snapshot には追記順を表す整数が要るため、追記専用で削除も更新もしない
 * company_audit_events の rowid を内部の id として使う。rowid は外へ出さない。
 */
export class AuditEventSourceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  get relation(): SQL {
    return sql.raw(`SELECT event.rowid AS id, event.event_id, event.request_id,
  event.actor_account_id, employee_context.employee_id AS actor_employee_id, event.action,
  event.target_type, event.target_id, event.outcome, event.reason_code, event.authorization_json,
  event.before_json, event.after_json, event.metadata_json, event.client_ip, event.client_name,
  event.created_at
FROM company_audit_events event
LEFT JOIN company_audit_event_employee_contexts employee_context
  ON employee_context.audit_event_id = event.id`)
  }

  get table(): SQL {
    return sql`(${this.relation}) company_audit_event_details`
  }

  conditions(filters: AuditEventFiltersValue): ReadonlyArray<SQL> {
    const conditions: SQL[] = []

    if (filters.actorAccountId !== undefined) {
      conditions.push(sql`actor_account_id = ${filters.actorAccountId}`)
    }

    if (filters.action !== undefined) {
      conditions.push(sql`action = ${filters.action}`)
    }

    if (filters.targetType !== undefined) {
      conditions.push(sql`target_type = ${filters.targetType}`)
    }

    if (filters.targetId !== undefined) {
      conditions.push(sql`target_id = ${filters.targetId}`)
    }

    if (filters.outcome !== undefined) {
      conditions.push(sql`outcome = ${filters.outcome}`)
    }

    if (filters.fromEpoch !== undefined) {
      conditions.push(sql`created_at >= ${filters.fromEpoch}`)
    }

    if (filters.toEpoch !== undefined) {
      conditions.push(sql`created_at < ${filters.toEpoch}`)
    }

    return conditions
  }

  /** 新しい順の並びで、位置の次（古い側）か前（新しい側）だけに絞る。 */
  beyond(position: Position): SQL {
    const comparison = position.direction === "next" ? sql`<` : sql`>`

    return sql`(created_at ${comparison} ${position.createdAt} OR (created_at = ${position.createdAt} AND id ${comparison} ${position.id}))`
  }

  where(conditions: ReadonlyArray<SQL>): SQL {
    return conditions.length === 0 ? sql`` : sql`WHERE ${sql.join([...conditions], sql` AND `)}`
  }
}
