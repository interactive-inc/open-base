import type { SystemAccountRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-account.repository"
import type { SystemSessionRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-session.repository"
import type { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { AccountSessionService } from "@open-base/core/system/identity/domain/services/account-session.service"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CreateSessionAuditService } from "@open-base/core/system/identity/domain/services/create-session-audit.service"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { SystemSessionAuditContext } from "@open-base/core/system/audit/domain/values/audit/system-session-audit-context.value"
import type { SystemSessionMaterialService } from "@open-base/core/system/identity/lib/auth/system-session-material-service"
import type { SystemAccessTokenIssuer } from "@open-base/core/system/identity/lib/auth/system-access-token-issuer"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { SessionId } from "@open-base/core/system/identity/lib/authentication/session-id"
import { SessionRotationValue } from "@open-base/core/system/identity/domain/values/auth/session-rotation.value"
import { SessionEntity } from "@open-base/core/system/identity/domain/entities/session.entity"

const createSessionAuditService = new CreateSessionAuditService()

const accountSessionService = new AccountSessionService()

type Deps = Readonly<{
  accountRepository: SystemAccountRepository
  sessionRepository: SystemSessionRepository
  systemAuditEventRepository: OpenAuditWriter
  materialService: SystemSessionMaterialService
  accessTokenIssuer: SystemAccessTokenIssuer
}>

type Props = Readonly<{
  /** 配備の設定。Session の期限と、認証からの絶対寿命。 */
  sessionTtlMilliseconds: number
  sessionMaxLifetimeMilliseconds: number
  rawToken: string
  now: Date
  auditContext: SystemSessionAuditContext
}>

type RotateSystemSessionResult =
  | Readonly<{
      kind: "rotated"
      accountId: AccountId
      tokenVersion: number
      accessToken: string
      rawToken: string
      sessionId: SessionId
      expiresAt: Date
    }>
  | Readonly<{ kind: "rejected"; reason: "reused" | "invalid" }>

/**
 * システムセッションをローテーションする。後継はfamilyの認証時刻を引き継ぎ、
 * 絶対寿命を過ぎたfamilyはrefreshを拒否して失効させ、再ログインを求める。
 */
export class RotateSystemSession {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<RotateSystemSessionResult | Error> {
    const nowEpochMilliseconds = props.now.getTime()
    const expiresAtEpochMilliseconds = nowEpochMilliseconds + props.sessionTtlMilliseconds

    if (
      !Number.isSafeInteger(nowEpochMilliseconds) ||
      !Number.isSafeInteger(props.sessionTtlMilliseconds) ||
      props.sessionTtlMilliseconds <= 0 ||
      !Number.isSafeInteger(props.sessionMaxLifetimeMilliseconds) ||
      props.sessionMaxLifetimeMilliseconds <= 0 ||
      !Number.isSafeInteger(expiresAtEpochMilliseconds)
    ) {
      return new Error("System SessionEntity rotation time is invalid")
    }

    const tokenHash = await this.deps.materialService.hashRawToken(props.rawToken)

    if (tokenHash instanceof Error) {
      return tokenHash
    }

    const current = await this.deps.sessionRepository.find(tokenHash)

    if (current instanceof Error) {
      return current
    }

    if (current === null) {
      return this.rejectUnknown(props)
    }

    const useRejection = current.getUseRejection(props.now)

    if (useRejection === "rotated" || useRejection === "revoked") {
      return this.rejectKnown(current, "reused", props)
    }

    const lifetimeEnd = current.getLifetimeEnd(props.sessionMaxLifetimeMilliseconds)

    if (
      lifetimeEnd === null ||
      current.exceedsLifetime(props.now, props.sessionMaxLifetimeMilliseconds)
    ) {
      return this.rejectKnown(current, "invalid", props, "session_lifetime_exceeded")
    }

    if (useRejection !== null) {
      return this.rejectKnown(current, "invalid", props)
    }

    const accountSession = accountSessionService.resolve(
      await this.deps.accountRepository.find(current.accountId),
      current.tokenVersion,
    )

    if (accountSession instanceof Error) {
      return accountSession
    }

    if (accountSession.kind === "rejected") {
      return this.rejectKnown(current, "invalid", props)
    }

    const sessionId = this.deps.materialService.generateSessionId()

    if (sessionId instanceof Error) {
      return sessionId
    }

    const rawToken = this.deps.materialService.generateRawToken()

    if (rawToken instanceof Error) {
      return rawToken
    }

    const successorTokenHash = await this.deps.materialService.hashRawToken(rawToken)

    if (successorTokenHash instanceof Error) {
      return successorTokenHash
    }

    const expiresAt = new Date(Math.min(expiresAtEpochMilliseconds, lifetimeEnd.getTime()))

    const successor = SessionEntity.create({
      id: sessionId,
      accountId: current.accountId,
      familyId: current.familyId,
      tokenHash: successorTokenHash,
      tokenVersion: accountSession.account.tokenVersion,
      authenticatedAt: current.authenticatedAt,
      createdAt: props.now,
      expiresAt,
      rotatedAt: null,
      revokedAt: null,
    })

    if (successor instanceof Error) {
      return successor
    }

    const rotation = SessionRotationValue.create(current, successor, props.now)

    if (rotation instanceof Error) {
      return rotation
    }

    const audits = createSessionAuditService.rotation(this.c.var.uuid, rotation, props.auditContext)

    if (audits instanceof Error) {
      return audits
    }

    const accessToken = await this.deps.accessTokenIssuer.issue({
      accountId: successor.accountId,
      tokenVersion: successor.tokenVersion,
      sessionFamilyId: successor.familyId,
      now: props.now,
    })

    if (accessToken instanceof Error) {
      return accessToken
    }

    const decision = await this.deps.sessionRepository.rotateWithAudit(rotation, audits)

    if (decision instanceof Error) {
      return decision
    }

    if (decision !== "rotated") {
      return Object.freeze({ kind: "rejected" as const, reason: decision })
    }

    return Object.freeze({
      kind: "rotated" as const,
      accountId: successor.accountId,
      tokenVersion: successor.tokenVersion,
      accessToken,
      rawToken,
      sessionId: successor.id,
      expiresAt,
    })
  }

  private async rejectUnknown(command: Props): Promise<RotateSystemSessionResult | Error> {
    const audit = createSessionAuditService.create(this.c.var.uuid(), {
      actorAccountId: null,
      action: SYSTEM_AUDIT_ACTIONS.authSessionRotate,
      targetId: null,
      outcome: "denied",
      reasonCode: "session_invalid",
      occurredAt: command.now,
      context: command.auditContext,
    })

    if (audit instanceof Error) {
      return audit
    }

    const appendError = await this.deps.systemAuditEventRepository.append(audit)

    return appendError instanceof Error
      ? appendError
      : Object.freeze({ kind: "rejected" as const, reason: "invalid" as const })
  }

  private async rejectKnown(
    current: SessionEntity,
    reason: "reused" | "invalid",
    command: Props,
    reasonCode:
      | "refresh_token_reused"
      | "session_invalid"
      | "session_lifetime_exceeded" = reason === "reused"
      ? "refresh_token_reused"
      : "session_invalid",
  ): Promise<RotateSystemSessionResult | Error> {
    const audit = createSessionAuditService.create(this.c.var.uuid(), {
      actorAccountId: current.accountId,
      action: SYSTEM_AUDIT_ACTIONS.authSessionRotate,
      targetId: current.id,
      outcome: "denied",
      reasonCode,
      occurredAt: command.now,
      context: command.auditContext,
    })

    if (audit instanceof Error) {
      return audit
    }

    const revocationError = await this.deps.sessionRepository.revokeFamilyWithAudit({
      familyId: current.familyId,
      revokedAt: command.now,
      audit,
    })

    return revocationError instanceof Error
      ? revocationError
      : Object.freeze({ kind: "rejected" as const, reason })
  }
}
