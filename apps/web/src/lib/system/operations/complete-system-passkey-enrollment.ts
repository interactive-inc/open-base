import { createContext } from "@open-base/core/lib/database/create-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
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
  if (tokenHash === null || tokenHash instanceof Error) {
    return tokenHash
  }
  const execution = createContext(context)
  const repository = new SystemPasskeyEnrollmentAdapter(execution)
  const target = await repository.findUsable(tokenHash, input.now)
  if (target === null || target instanceof Error) {
    return target
  }
  const event = createAuditEvent(execution.var.uuid(), {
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
  if (event instanceof Error) {
    return event
  }
  const consumed = await repository.consume(
    tokenHash,
    input.now,
    new SystemAuditEventRepository(execution).prepareAppend(event),
  )
  if (consumed === null || consumed instanceof Error) {
    return consumed
  }
  return target
}
