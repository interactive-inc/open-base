import type { SystemAccountRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-account.repository"
import type { SystemSessionRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-session.repository"
import { AccountSessionService } from "@open-base/core/system/identity/domain/services/account-session.service"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CreateSessionAuditService } from "@open-base/core/system/identity/domain/services/create-session-audit.service"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { SystemSessionMaterialService } from "@open-base/core/system/identity/lib/auth/system-session-material-service"
import type { SystemAccessTokenIssuer } from "@open-base/core/system/identity/lib/auth/system-access-token-issuer"
import type { SystemSessionAuditContext } from "@open-base/core/system/audit/domain/values/audit/system-session-audit-context.value"
import type { AccountSessionRejection } from "@open-base/core/system/identity/domain/services/account-session.service"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { SessionId } from "@open-base/core/system/identity/lib/authentication/session-id"
import { SessionEntity } from "@open-base/core/system/identity/domain/entities/session.entity"

const createSessionAuditService = new CreateSessionAuditService()

const accountSessionService = new AccountSessionService()

type Deps = Readonly<{
  accountRepository: SystemAccountRepository
  sessionRepository: SystemSessionRepository
  materialService: SystemSessionMaterialService
  accessTokenIssuer: SystemAccessTokenIssuer
}>

type Props = Readonly<{
  /** 配備の設定。Session の期限と、認証からの絶対寿命。 */
  sessionTtlMilliseconds: number
  sessionMaxLifetimeMilliseconds: number
  accountId: AccountId
  tokenVersion: number
  now: Date
  auditContext: SystemSessionAuditContext
}>

export type IssueSystemSessionResult =
  | Readonly<{
      kind: "issued"
      accountId: AccountId
      tokenVersion: number
      accessToken: string
      rawToken: string
      sessionId: SessionId
      expiresAt: Date
    }>
  | Readonly<{
      kind: "rejected"
      reason: AccountSessionRejection | "account_not_found"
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
      Math.min(props.sessionTtlMilliseconds, props.sessionMaxLifetimeMilliseconds)

    if (
      !Number.isSafeInteger(nowEpochMilliseconds) ||
      !Number.isSafeInteger(props.sessionTtlMilliseconds) ||
      props.sessionTtlMilliseconds <= 0 ||
      !Number.isSafeInteger(props.sessionMaxLifetimeMilliseconds) ||
      props.sessionMaxLifetimeMilliseconds <= 0 ||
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
