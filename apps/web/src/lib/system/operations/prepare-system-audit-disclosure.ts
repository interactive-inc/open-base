import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import type { SystemAuthorizationContext } from "@open-base/core/system/identity/configuration/system-context"
import { SystemAuditDisclosureReadAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/system-audit-disclosure-read.adapter"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemAuditDisclosureHttpError } from "@/lib/system/errors"

/** HTTPの読取目的と現在の資格を開示条件へ渡し、拒否も監査する。 */
export async function prepareSystemAuditDisclosure(
  context: SystemD1Context & SystemAuthorizationContext,
  input: Readonly<{
    permission: string
    purpose: string | null
    now: Date
    action: string
    targetId: string | null
  }>,
) {
  const proof = await new SystemAuditDisclosureReadAdapter(context).prepare({
    accountId: context.var.userId,
    tokenVersion: context.var.accountTokenVersion,
    sessionFamilyId: context.var.accountSessionFamilyId ?? null,
    permission: input.permission,
    purpose: input.purpose,
    now: input.now,
  })
  if (!(proof instanceof Error)) return proof
  if (proof.kind === "forbidden") {
    const audit = createAuditEvent({
      actorAccountId: context.var.userId,
      action: input.action,
      targetType: "system:audit-event",
      targetId: input.targetId,
      outcome: "denied",
      reasonCode: "disclosure_forbidden",
      authorizationJson: JSON.stringify({
        required_permission_keys: [input.permission],
        purpose: input.purpose,
      }),
      beforeJson: null,
      afterJson: null,
      metadataJson: null,
      occurredAt: input.now,
    })
    if (
      audit instanceof Error ||
      (await new SystemAuditEventRepository(context).writeDenied(audit)) instanceof Error
    )
      throw new SystemAuditDisclosureHttpError({
        status: 503,
        code: "audit_unavailable",
        detail: "監査を記録できません",
      })
    throw new SystemAuditDisclosureHttpError({
      status: 403,
      code: "forbidden",
      detail: "監査の開示条件を満たしていません",
    })
  }
  throw new SystemAuditDisclosureHttpError({
    status: 503,
    code: "audit_unavailable",
    detail: "監査の開示条件を確認できません",
    cause: proof,
  })
}
