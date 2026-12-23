import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnavailableError } from "@open-base/core/lib/errors"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

export class EmployedActorAuditAdapter {
  constructor(private readonly c: Context) {}
  forRequest(
    props: Readonly<{
      accountId: AccountId
      now: Date
      requestId: string
      permission: string
      guards: readonly D1PreparedStatement[]
    }>,
  ) {
    const append = new SystemAuditWriter(this.c)
    const now = props.now
    const permission = props.permission
    const requestId = props.requestId

    return {
      disclose: async (
        target: string,
        records: ReadonlyArray<{ id: string; revision: number }>,
      ) => {
        const event = createAuditEvent(this.c.var.uuid(), {
          actorAccountId: props.accountId,
          action: `${target}.records.read`,
          targetType: target,
          targetId: records.length === 1 ? records[0]!.id : null,
          outcome: "succeeded",
          reasonCode: null,
          authorizationJson: JSON.stringify({ permission }),
          beforeJson: null,
          afterJson: null,
          metadataJson: JSON.stringify({ records, request_id: requestId }),
          occurredAt: now,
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
      audit: (target: string, id: string, revision: number, action = `${target}.record.saved`) => {
        const event = createAuditEvent(this.c.var.uuid(), {
          actorAccountId: props.accountId,
          action,
          targetType: target,
          targetId: id,
          outcome: "succeeded",
          reasonCode: null,
          authorizationJson: JSON.stringify({ permission }),
          beforeJson: null,
          afterJson: null,
          metadataJson: JSON.stringify({ revision, request_id: requestId }),
          occurredAt: now,
        })

        if (event instanceof Error) {
          throw new UnavailableError("audit_unavailable", "audit_unavailable")
        }

        return append.prepareAppend(event)
      },
    }
  }
}
