import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenSystemAuditEventQuery } from "@open-base/core/system/audit/interface/operations/open-system-audit-event-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { PreparedSystemAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-system-audit-disclosure"
import { auditDisclosureFieldSchema } from "@open-base/core/system/audit/lib/events/system-audit-disclosure-policy"
import type { SystemAuditDisclosedEvent } from "@open-base/core/system/audit/lib/events/system-audit-disclosed-event"
import { PreservedRecordDisclosureDeniedError } from "@open-base/core/system/record/domain/errors"
import { sql } from "drizzle-orm"

/** 保全・保持・開示版が参照する監査を全件要求し、欠損や非開示を完全な出力へ混ぜない。 */
export class ReadPreservedRecordAuditReceiptsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async read(eventIds: ReadonlyArray<string>, disclosure: PreparedSystemAuditDisclosure) {
    if (disclosure.assertions.length === 0) {
      return new Error("audit receipt authorization is required")
    }

    if (
      !auditDisclosureFieldSchema.options.every((field) => disclosure.value.fields.includes(field))
    ) {
      return new PreservedRecordDisclosureDeniedError()
    }

    if (eventIds.length === 0 || eventIds.some((id) => id.length === 0 || id.length > 256)) {
      return new Error("required audit receipt identifiers are invalid")
    }

    const ids = [...new Set(eventIds)].toSorted()
    const events: SystemAuditDisclosedEvent[] = []
    const guards: D1PreparedStatement[] = []
    const reader = new OpenSystemAuditEventQuery(this.c)

    const chunks = Array.from({ length: Math.ceil(ids.length / 100) }, (_, index) =>
      ids.slice(index * 100, (index + 1) * 100),
    )

    for (const chunk of chunks) {
      const encoded = JSON.stringify(chunk)

      const page = await reader.list(
        {
          action: null,
          actorAccountId: null,
          outcome: null,
          targetType: null,
          targetId: null,
          occurredFrom: null,
          occurredTo: null,
          limit: 100,
          offset: 0,
          boundary: null,
        },
        disclosure,
        sql`event_id IN (SELECT value FROM json_each(${encoded}))`,
      )

      if (page instanceof Error) {
        return page
      }

      if (page.total !== chunk.length || page.events.length !== chunk.length) {
        return new Error("required audit receipts are missing or undisclosed")
      }

      for (const event of page.events) {
        if (!chunk.includes(event.eventId) || event.redactedFields.length !== 0) {
          return new Error("required audit receipt is incomplete")
        }

        events.push(event)
      }

      guards.push(
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN COUNT(*) = ${chunk.length} THEN 1
        ELSE json_extract('{}', 'record_audit_receipts_changed') END
        FROM system_audit_events WHERE event_id IN (SELECT value FROM json_each(${encoded}))`,
        ),
      )
    }

    return Object.freeze({
      events: Object.freeze(
        events.toSorted((left, right) => left.eventId.localeCompare(right.eventId)),
      ),
      guards: Object.freeze(guards),
    })
  }
}
