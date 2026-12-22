import type { Context } from "@open-base/core/lib/database/execution-context"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import type { AuthorizeSystemAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-system-audit-disclosure"
import type { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"

type Props = Readonly<{
  accountId: string
  tokenVersion: number
  sessionFamilyId: string | null
  permission: string
  purpose: string | null
  now: Date
  action: string
  targetId: string | null
}>

/** 開示の拒否を記録できない場合は監査不能として扱う。 */
export class AuthorizeAuditDisclosure {
  constructor(
    private readonly c: Context,
    private readonly disclosure: AuthorizeSystemAuditDisclosure,
    private readonly auditRepository: SystemAuditEventRepository,
  ) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const proof = await this.disclosure.prepare({
      accountId: props.accountId,
      tokenVersion: props.tokenVersion,
      sessionFamilyId: props.sessionFamilyId,
      permission: props.permission,
      purpose: props.purpose,
      now: props.now,
    })

    if (!(proof instanceof Error)) {
      return proof
    }

    if (proof.kind === "forbidden") {
      const audit = createAuditEvent(this.c.var.uuid(), {
        actorAccountId: props.accountId,
        action: props.action,
        targetType: "system:audit-event",
        targetId: props.targetId,
        outcome: "denied",
        reasonCode: "disclosure_forbidden",
        authorizationJson: JSON.stringify({
          required_permission_keys: [props.permission],
          purpose: props.purpose,
        }),
        beforeJson: null,
        afterJson: null,
        metadataJson: null,
        occurredAt: props.now,
      })

      if (
        audit instanceof Error ||
        (await this.auditRepository.writeDenied(audit)) instanceof Error
      ) {
        return "audit_unavailable" as const
      }

      return "forbidden" as const
    }

    return proof
  }
}
