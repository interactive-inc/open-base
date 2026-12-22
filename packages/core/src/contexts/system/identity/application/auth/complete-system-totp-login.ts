import { ConflictError } from "@open-base/core/lib/errors"
import type { SystemTotpCredentialRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-totp-credential.repository"
import type { SystemTotpLoginChallengeRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-totp-login-challenge.repository"
import type { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import {
  matchSystemTotpFactor,
  type SystemTotpFactorMethod,
} from "@open-base/core/system/identity/lib/auth/match-system-totp-factor"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { systemLoginCodeHash } from "@open-base/core/system/identity/lib/auth/system-login-code-hash"

type LoginRateLimitGateResult = {
  limited: boolean
}

type Deps = Readonly<{
  systemTotpCredentialRepository: SystemTotpCredentialRepository
  systemTotpLoginChallengeRepository: SystemTotpLoginChallengeRepository
  rateLimit: Readonly<{
    recordAndCheckSecondFactor: (
      props: Readonly<{
        accountId: string
        now?: number
      }>,
    ) => Promise<LoginRateLimitGateResult>
    resetSecondFactor: (
      props: Readonly<{
        accountId: string
      }>,
    ) => Promise<void>
  }>
  systemAuditEventRepository: OpenAuditWriter
}>

type Props = Readonly<{ challenge: string; code: string; keyMaterial: string }>

type SystemTotpLoginCompletion = Readonly<{
  kind: "completed"
  accountId: AccountId
  tokenVersion: number
  method: SystemTotpFactorMethod
  remainingRecoveryCodes: number
}>

type SystemTotpLoginRejection = Readonly<{
  kind: "rejected"
  reason: "invalid_challenge" | "invalid_code" | "rate_limited"
  accountId: AccountId | null
}>

/**
 * ログインの 2 段目。challenge とワンタイムコード（または復旧コード）を確かめ、コードの使用と
 * challenge の消費を同じbatchで確定させる。session の発行は呼び出し側（製品）が行う。
 */
export class CompleteSystemTotpLogin {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<SystemTotpLoginCompletion | SystemTotpLoginRejection | Error> {
    const now = this.c.var.now()

    if (!Number.isSafeInteger(now.getTime())) {
      return new Error("System clock is invalid")
    }

    const challengeHash = await systemLoginCodeHash(props.challenge)

    if (challengeHash instanceof Error) {
      return challengeHash
    }

    const challenge = await this.deps.systemTotpLoginChallengeRepository.find(challengeHash)

    if (challenge instanceof Error) {
      return challenge
    }

    if (challenge === null || !challenge.acceptsCodeAt(now)) {
      return this.rejected("invalid_challenge", challenge?.accountId ?? null)
    }

    const gate = await this.deps.rateLimit.recordAndCheckSecondFactor({
      accountId: challenge.accountId,
      now: now.getTime(),
    })

    if (gate.limited) {
      return this.rejected("rate_limited", challenge.accountId)
    }

    const credential = await this.deps.systemTotpCredentialRepository.find(challenge.accountId)

    if (credential instanceof Error) {
      return credential
    }

    if (credential === null || !credential.isActive) {
      return this.rejected("invalid_challenge", challenge.accountId)
    }

    const matched = await matchSystemTotpFactor({
      credential,
      code: props.code,
      keyMaterial: props.keyMaterial,
      now,
    })

    if (matched instanceof Error) {
      return matched
    }

    if (matched === null) {
      const denied = createAuditEvent(this.c.var.uuid(), {
        actorAccountId: challenge.accountId,
        action: SYSTEM_AUDIT_ACTIONS.authTotpLoginDenied,
        targetType: "system:account",
        targetId: challenge.accountId,
        outcome: "denied",
        reasonCode: "invalid_code",
        authorizationJson: null,
        beforeJson: null,
        afterJson: null,
        metadataJson: null,
        occurredAt: now,
      })

      if (denied instanceof Error) {
        return denied
      }

      const recorded = await this.deps.systemTotpLoginChallengeRepository.recordFailure(
        challenge,
        this.deps.systemAuditEventRepository.prepareAppend(denied),
      )

      if (recorded instanceof Error) {
        return recorded
      }

      return this.rejected("invalid_code", challenge.accountId)
    }

    const recoveryCodeUsed =
      matched.method === "recovery_code"
        ? createAuditEvent(this.c.var.uuid(), {
            actorAccountId: challenge.accountId,
            action: SYSTEM_AUDIT_ACTIONS.authTotpRecoveryCodeUsed,
            targetType: "system:account",
            targetId: challenge.accountId,
            outcome: "succeeded",
            reasonCode: null,
            authorizationJson: null,
            beforeJson: null,
            afterJson: null,
            metadataJson: JSON.stringify({
              remaining_recovery_codes: matched.credential.recoveryCodeHashes.length,
            }),
            occurredAt: now,
          })
        : null

    if (recoveryCodeUsed instanceof Error) {
      return recoveryCodeUsed
    }

    const written = await this.deps.systemTotpCredentialRepository.write(
      { kind: "update", previous: credential, credential: matched.credential },
      [
        ...this.deps.systemTotpLoginChallengeRepository.prepareConsume(challenge, now),
        ...(recoveryCodeUsed === null
          ? []
          : this.deps.systemAuditEventRepository.prepareAppend(recoveryCodeUsed)),
      ],
    )

    if (written instanceof ConflictError) {
      return this.rejected("invalid_challenge", challenge.accountId)
    }

    if (written instanceof Error) {
      return written
    }

    await this.deps.rateLimit.resetSecondFactor({ accountId: challenge.accountId })

    return Object.freeze({
      kind: "completed",
      accountId: challenge.accountId,
      tokenVersion: challenge.tokenVersion,
      method: matched.method,
      remainingRecoveryCodes: matched.credential.recoveryCodeHashes.length,
    })
  }

  private rejected(
    reason: SystemTotpLoginRejection["reason"],
    accountId: AccountId | null,
  ): SystemTotpLoginRejection {
    return Object.freeze({ kind: "rejected" as const, reason, accountId })
  }
}
