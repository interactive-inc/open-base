import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import type { AuthorizeSystemAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-system-audit-disclosure"
import type { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"

type Props = Readonly<{
  accountId: string
  tokenVersion: number
  sessionFamilyId: string | null
  permission: string
  purpose: string | null
  now: Date
  action: string
  targetId: string | null
  controls?: Readonly<{ hasReadPermission: boolean }>
}>

/** 開示の拒否を記録できない場合は監査不能として扱う。 */
export class AuthorizeAuditDisclosure {
  constructor(
    private readonly c: Context,
    private readonly disclosure: AuthorizeSystemAuditDisclosure,
    private readonly auditRepository: SystemAuditWriter,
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
      if (
        !props.controls ||
        (props.controls.hasReadPermission &&
          proof.value.targetTypes === null &&
          proof.value.redactedFields.length === 0)
      ) {
        return proof
      }
    } else if (proof.kind !== "forbidden") {
      return proof
    }

    const audit = SystemAuditEventValue.create(this.c.var.uuid(), {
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
}
