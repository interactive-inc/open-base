import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnavailableError } from "@open-base/core/lib/errors"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"

export class EmployedActorAuditAdapter {
  constructor(private readonly c: Context) {}
  forRequest(
    props: Readonly<{
      accountId: AccountIdValue["value"]
      now: Date
      requestId: string
      permission: string
      guards: readonly D1PreparedStatement[]
    }>,
  ): Pick<RevisionAccess, "audit" | "disclose"> {
    const append = new SystemAuditWriter(this.c)

    return {
      disclose: async (target, records) => {
        const event = SystemAuditEventValue.create(this.c.var.uuid(), {
          actorAccountId: props.accountId,
          action: `${target}.records.read`,
          targetType: target,
          targetId: records.length === 1 ? records[0]!.id : null,
          outcome: "succeeded",
          reasonCode: null,
          authorizationJson: JSON.stringify({ permission: props.permission }),
          beforeJson: null,
          afterJson: null,
          metadataJson: JSON.stringify({ records, request_id: props.requestId }),
          occurredAt: props.now,
        })

        if (event instanceof Error) {
          throw new UnavailableError("audit_unavailable", "audit_unavailable")
        }

        try {
          await this.c.env.DB.batch([...props.guards, ...append.prepareAppend(event)])
        } catch {
          throw new UnavailableError("disclosure_unavailable", "disclosure_unavailable")
        }
      },
      audit: (change) => {
        const event = SystemAuditEventValue.create(this.c.var.uuid(), {
          actorAccountId: props.accountId,
          action: change.action,
          targetType: change.targetType,
          targetId: change.targetId,
          outcome: "succeeded",
          reasonCode: null,
          authorizationJson: JSON.stringify({ permission: props.permission }),
          beforeJson: null,
          afterJson: null,
          metadataJson: JSON.stringify({ revision: change.revision, request_id: props.requestId }),
          occurredAt: props.now,
        })

        if (event instanceof Error) {
          throw new UnavailableError("audit_unavailable", "audit_unavailable")
        }

        return append.prepareAppend(event)
      },
    }
  }
}
