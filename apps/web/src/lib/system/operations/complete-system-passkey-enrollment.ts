import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import {
  SystemPasskeyEnrollmentAdapter,
  type SystemPasskeyEnrollmentTarget,
} from "@open-base/core/system/identity/infrastructure/adapters/auth/system-passkey-enrollment.adapter"
import { hashSystemPasskeyEnrollmentToken } from "@open-base/core/system/identity/lib/auth/hash-system-passkey-enrollment-token"

/**
 * パスキーの登録を検証した後に招待を消費する。消費とIdentityの有効化と監査は同じbatchで行う。
 * 使えない招待や同時に使われた招待は null を返す。
 */
export async function completeSystemPasskeyEnrollment(
  context: SystemD1Context,
  input: Readonly<{ token: string; now: Date }>,
): Promise<SystemPasskeyEnrollmentTarget | null | Error> {
  const tokenHash = await hashSystemPasskeyEnrollmentToken(input.token)
  if (tokenHash === null || tokenHash instanceof Error) return tokenHash
  const repository = new SystemPasskeyEnrollmentAdapter(context)
  const target = await repository.findUsable(tokenHash, input.now)
  if (target === null || target instanceof Error) return target
  const event = createAuditEvent({
    actorAccountId: target.accountId,
    action: SYSTEM_AUDIT_ACTIONS.authPasskeyEnrollmentCompleted,
    targetType: "system:account",
    targetId: target.accountId,
    outcome: "succeeded",
    reasonCode: null,
    authorizationJson: null,
    beforeJson: null,
    afterJson: null,
    metadataJson: null,
    occurredAt: input.now,
  })
  if (event instanceof Error) return event
  const consumed = await repository.consume(
    tokenHash,
    input.now,
    new SystemAuditEventRepository(context).prepareAppend(event),
  )
  if (consumed === null || consumed instanceof Error) return consumed
  return target
}
