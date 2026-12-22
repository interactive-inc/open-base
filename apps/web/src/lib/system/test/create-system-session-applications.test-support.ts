import { createContext } from "@open-base/core/lib/database/create-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import { IssueSystemSession } from "@open-base/core/system/identity/application/auth/issue-system-session"
import { RevokeSystemSession } from "@open-base/core/system/identity/application/auth/revoke-system-session"
import { RotateSystemSession } from "@open-base/core/system/identity/application/auth/rotate-system-session"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemAccountRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-account.repository"
import { SystemAccessTokenIssuer } from "@open-base/core/system/identity/lib/auth/system-access-token-issuer"
import { SystemSessionMaterialService } from "@open-base/core/system/identity/lib/auth/system-session-material-service"
import { SystemSessionRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-session.repository"

type Props = Readonly<{
  context: SystemD1Context
  jwtSecret: string
  sessionTtlMilliseconds: number
  sessionMaxLifetimeMilliseconds?: number
}>

export type SystemSessionApplications = Readonly<{
  issue: IssueSystemSession
  authenticate: Readonly<{
    execute: (
      command: Readonly<{ rawToken: string; now: Date }>,
    ) => ReturnType<SystemSessionRepository["authenticate"]>
  }>
  rotate: RotateSystemSession
  revoke: RevokeSystemSession
}>

/** System Sessionの各操作を結合テスト用に配線する。 */
export function createSystemSessionApplications(props: Props): SystemSessionApplications | Error {
  if (!Number.isSafeInteger(props.sessionTtlMilliseconds) || props.sessionTtlMilliseconds <= 0) {
    return new Error("System Session lifetime is invalid")
  }

  const c = createContext(props.context)
  const accountRepository = new SystemAccountRepository(c)
  const sessionRepository = new SystemSessionRepository(c)
  const auditAppender = new SystemAuditEventRepository(c)
  const materialService = new SystemSessionMaterialService()
  const accessTokenIssuer = new SystemAccessTokenIssuer(props.jwtSecret)

  return Object.freeze({
    issue: new IssueSystemSession(c, {
      accountRepository,
      sessionRepository,
      materialService,
      accessTokenIssuer,
      sessionTtlMilliseconds: props.sessionTtlMilliseconds,
      sessionMaxLifetimeMilliseconds: props.sessionMaxLifetimeMilliseconds ?? 2_592_000_000,
    }),
    authenticate: Object.freeze({
      execute: (command: Parameters<SystemSessionRepository["authenticate"]>[0]) =>
        sessionRepository.authenticate(command, materialService),
    }),
    rotate: new RotateSystemSession(c, {
      accountRepository,
      sessionRepository,
      systemAuditEventRepository: auditAppender,
      materialService,
      accessTokenIssuer,
      sessionTtlMilliseconds: props.sessionTtlMilliseconds,
      sessionMaxLifetimeMilliseconds: props.sessionMaxLifetimeMilliseconds ?? 2_592_000_000,
    }),
    revoke: new RevokeSystemSession(c, { sessionRepository, materialService }),
  })
}
