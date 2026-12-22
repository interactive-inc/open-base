import type { SystemSessionRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-session.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CreateSessionAuditService } from "@open-base/core/system/identity/domain/services/create-session-audit.service"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { SystemSessionAuditContext } from "@open-base/core/system/audit/domain/values/audit/system-session-audit-context.value"
import type { SystemSessionMaterialService } from "@open-base/core/system/identity/lib/auth/system-session-material-service"

const createSessionAuditService = new CreateSessionAuditService()

type Deps = Readonly<{
  sessionRepository: SystemSessionRepository
  materialService: SystemSessionMaterialService
}>

type Props = Readonly<{
  rawToken: string
  now: Date
  auditContext: SystemSessionAuditContext
}>

type RevokeSystemSessionResult = Readonly<{ kind: "completed" }>

/** システムセッションを失効する。 */
export class RevokeSystemSession {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<RevokeSystemSessionResult | Error> {
    if (!Number.isSafeInteger(props.now.getTime())) {
      return new Error("System Session revocation time is invalid")
    }

    const tokenHash = await this.deps.materialService.hashRawToken(props.rawToken)

    if (tokenHash instanceof Error) {
      return tokenHash
    }

    const session = await this.deps.sessionRepository.find(tokenHash)

    if (session instanceof Error) {
      return session
    }

    if (session === null || session.revokedAt !== null) {
      return RevokeSystemSession.completed()
    }

    const audit = createSessionAuditService.create(this.c.var.uuid(), {
      actorAccountId: session.accountId,
      action: SYSTEM_AUDIT_ACTIONS.authSessionRevoke,
      targetId: session.id,
      outcome: "succeeded",
      reasonCode: null,
      occurredAt: props.now,
      context: props.auditContext,
    })

    if (audit instanceof Error) {
      return audit
    }

    const revocationError = await this.deps.sessionRepository.revokeFamilyWithAudit({
      familyId: session.familyId,
      revokedAt: props.now,
      audit,
    })

    return revocationError instanceof Error ? revocationError : RevokeSystemSession.completed()
  }

  private static completed(): RevokeSystemSessionResult {
    return Object.freeze({ kind: "completed" as const })
  }
}
