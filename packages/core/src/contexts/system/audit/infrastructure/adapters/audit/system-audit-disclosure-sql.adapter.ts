import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { auditDisclosureFieldSchema } from "@open-base/core/system/audit/lib/events/system-audit-disclosure-policy"
import type { SystemAuditDisclosureValue } from "@open-base/core/system/audit/domain/values/audit/system-audit-disclosure.value"
import type { z } from "zod"

type OperationOptions = Readonly<{ value: SystemAuditDisclosureValue }>

/** 開示済みの列を射影と絞り込みの両方へ提供する。 */
export class SystemAuditDisclosureSqlAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  forDisclosure(options: OperationOptions) {
    return Object.freeze({
      field: this.field.bind(this, options),
      condition: this.condition.bind(this, options),
      projection: this.projection.bind(this, options),
    })
  }

  field(options: OperationOptions, field: z.output<typeof auditDisclosureFieldSchema>) {
    const name = auditDisclosureFieldSchema.parse(field)

    return options.value.fields.includes(name) ? sql.raw(name) : sql`NULL`
  }

  condition(options: OperationOptions) {
    return options.value.targetTypes === null
      ? sql`1 = 1`
      : sql`target_type IN (SELECT value FROM json_each(${JSON.stringify(options.value.targetTypes)}))`
  }

  projection(options: OperationOptions) {
    return sql<string>`json_object('eventId', event_id, 'actorAccountId', ${this.field(options, "actor_account_id")},
      'action', action, 'targetType', target_type, 'targetId', ${this.field(options, "target_id")}, 'outcome', outcome,
      'reasonCode', ${this.field(options, "reason_code")}, 'authorizationJson', ${this.field(options, "authorization_json")},
      'beforeJson', ${this.field(options, "before_json")}, 'afterJson', ${this.field(options, "after_json")}, 'metadataJson', ${this.field(options, "metadata_json")},
      'occurredAtEpochMilliseconds', occurred_at,
      'redactedFields', json(${JSON.stringify(auditDisclosureFieldSchema.options.filter((field) => !options.value.fields.includes(field)))}))`.as(
      "snapshot_json",
    )
  }
}
