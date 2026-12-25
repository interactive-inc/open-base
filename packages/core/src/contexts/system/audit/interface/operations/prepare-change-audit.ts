import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PayloadTooLargeError, UnavailableError } from "@open-base/core/lib/errors"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"

type Props = Readonly<{
  actorAccountId: string
  /** 変更を許した資格。 */
  authorization: Readonly<Record<string, unknown>>
  change: Parameters<RevisionAccess["audit"]>[0]
  /** 要求を辿る情報。変更の補足と同じ所に残す。 */
  request: Readonly<Record<string, unknown>>
  occurredAt: Date
}>

/** `RevisionAccess` の `audit` が受け取った変更を、Systemの監査に残す文にする。作れなければ、変更も止める。 */
export class PrepareChangeAudit {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  execute(props: Props): ReadonlyArray<D1PreparedStatement> {
    const event = SystemAuditEventValue.create(props.change.eventId ?? this.c.var.uuid(), {
      actorAccountId: props.actorAccountId,
      action: props.change.action,
      targetType: props.change.targetType,
      targetId: props.change.targetId,
      outcome: "succeeded",
      reasonCode: props.change.reasonCode ?? null,
      authorizationJson: this.toJson(props.authorization),
      beforeJson: this.toJson(props.change.before ?? null),
      afterJson: this.toJson(props.change.after ?? null),
      metadataJson: this.toJson({
        ...props.change.metadata,
        ...(props.change.revision === undefined ? {} : { revision: props.change.revision }),
        ...props.request,
      }),
      occurredAt: props.occurredAt,
    })

    if (event instanceof Error) {
      throw new UnavailableError("audit_unavailable", "audit_unavailable", { cause: event })
    }

    return new SystemAuditWriter(this.c).prepareAppend(event)
  }

  private toJson(value: Readonly<Record<string, unknown>> | null): string | null {
    const json = StableSystemAuditJsonValue.create(value)

    if (json instanceof Error && json.code === "payload_too_large") {
      throw new PayloadTooLargeError("change is too large to audit", "audit_too_large", {
        cause: json,
      })
    }

    if (json instanceof Error) {
      throw new UnavailableError("audit_unavailable", "audit_unavailable", { cause: json })
    }

    return json?.toString() ?? null
  }
}
