import type { SystemAccountRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-account.repository"
import type { SystemSessionRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-session.repository"
import { AccountSessionService } from "@open-base/core/system/identity/domain/services/account-session.service"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CreateSessionAuditService } from "@open-base/core/system/identity/domain/services/create-session-audit.service"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type {
  IssueSystemSessionCommand,
  IssueSystemSessionResult,
  SystemAccessTokenIssuer,
  SystemSessionMaterial,
} from "@open-base/core/system/identity/interface/ports/system-session-issuance"
import { SessionEntity } from "@open-base/core/system/identity/domain/entities/session.entity"

const createSessionAuditService = new CreateSessionAuditService()

const accountSessionService = new AccountSessionService()

type Deps = Readonly<{
  accountRepository: SystemAccountRepository
  sessionRepository: SystemSessionRepository
  materialService: SystemSessionMaterial
  accessTokenIssuer: SystemAccessTokenIssuer
  sessionTtlMilliseconds: number
  sessionMaxLifetimeMilliseconds: number
}>

type Props = Readonly<{
  accountId: IssueSystemSessionCommand["accountId"]
  tokenVersion: number
  now: Date
  auditContext: IssueSystemSessionCommand["auditContext"]
}>

/** システムセッションを発行する。 */
export class IssueSystemSession {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<IssueSystemSessionResult | Error> {
    const nowEpochMilliseconds = props.now.getTime()

    // 初回のexpiresAtも絶対寿命を超えないようにし、寿命の設定がTTLより短い配備でも延長しない。
    const expiresAtEpochMilliseconds =
      nowEpochMilliseconds +
      Math.min(this.deps.sessionTtlMilliseconds, this.deps.sessionMaxLifetimeMilliseconds)

    if (
      !Number.isSafeInteger(nowEpochMilliseconds) ||
      !Number.isSafeInteger(this.deps.sessionTtlMilliseconds) ||
      this.deps.sessionTtlMilliseconds <= 0 ||
      !Number.isSafeInteger(this.deps.sessionMaxLifetimeMilliseconds) ||
      this.deps.sessionMaxLifetimeMilliseconds <= 0 ||
      !Number.isSafeInteger(expiresAtEpochMilliseconds)
    ) {
      return new Error("System SessionEntity issuance time is invalid")
    }

    const accountSession = accountSessionService.resolve(
      await this.deps.accountRepository.find(props.accountId),
      props.tokenVersion,
    )

    if (accountSession instanceof Error) {
      return accountSession
    }

    if (accountSession.kind === "rejected") {
      return Object.freeze({ kind: "rejected" as const, reason: accountSession.reason })
    }

    const sessionId = this.deps.materialService.generateSessionId()

    if (sessionId instanceof Error) {
      return sessionId
    }

    const familyId = this.deps.materialService.generateFamilyId()

    if (familyId instanceof Error) {
      return familyId
    }

    const rawToken = this.deps.materialService.generateRawToken()

    if (rawToken instanceof Error) {
      return rawToken
    }

    const tokenHash = await this.deps.materialService.hashRawToken(rawToken)

    if (tokenHash instanceof Error) {
      return tokenHash
    }

    const expiresAt = new Date(expiresAtEpochMilliseconds)

    const session = SessionEntity.create({
      id: sessionId,
      accountId: accountSession.account.id,
      familyId,
      tokenHash,
      tokenVersion: accountSession.account.tokenVersion,
      authenticatedAt: props.now,
      createdAt: props.now,
      expiresAt,
      rotatedAt: null,
      revokedAt: null,
    })

    if (session instanceof Error) {
      return session
    }

    const audit = createSessionAuditService.create(this.c.var.uuid(), {
      actorAccountId: session.accountId,
      action: SYSTEM_AUDIT_ACTIONS.authSessionCreate,
      targetId: session.id,
      outcome: "succeeded",
      reasonCode: null,
      occurredAt: props.now,
      context: props.auditContext,
    })

    if (audit instanceof Error) {
      return audit
    }

    const accessToken = await this.deps.accessTokenIssuer.issue({
      accountId: session.accountId,
      tokenVersion: session.tokenVersion,
      sessionFamilyId: session.familyId,
      now: props.now,
    })

    if (accessToken instanceof Error) {
      return accessToken
    }

    const creationError = await this.deps.sessionRepository.createWithAudit(session, audit)

    if (creationError instanceof Error) {
      return creationError
    }

    return Object.freeze({
      kind: "issued" as const,
      accountId: session.accountId,
      tokenVersion: session.tokenVersion,
      accessToken,
      rawToken,
      sessionId: session.id,
      expiresAt,
    })
  }
}
