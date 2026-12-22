import { ConflictError } from "@open-base/core/lib/errors"
import type { SystemTotpCredentialRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-totp-credential.repository"
import type { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { decryptSystemTotpSecret } from "@open-base/core/system/identity/lib/auth/decrypt-system-totp-secret"
import { generateSystemTotpRecoveryCodes } from "@open-base/core/system/identity/lib/auth/generate-system-totp-recovery-codes"
import { hashSystemTotpRecoveryCode } from "@open-base/core/system/identity/lib/auth/hash-system-totp-recovery-code"
import { verifySystemTotpCode } from "@open-base/core/system/identity/lib/auth/verify-system-totp-code"

type LoginRateLimitGateResult = {
  limited: boolean
}

type Deps = Readonly<{
  systemTotpCredentialRepository: SystemTotpCredentialRepository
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

type Props = Readonly<{ accountId: AccountId; code: string; keyMaterial: string }>

type SystemTotpActivation = Readonly<{ recoveryCodes: ReadonlyArray<string> }>

type SystemTotpActivationRejection = Readonly<{
  kind: "rejected"
  reason: "not_pending" | "invalid_code" | "rate_limited"
}>

/**
 * 認証アプリに表示された最初のコードを確かめて登録を有効にし、復旧コードを一度だけ返す。
 * 有効化は監査と同じbatchで確定させる。コードの試行はログインの 2 段目と同じ Account 単位の
 * 上限で数え、session を盗んだ第三者が総当たりで有効化して本人を締め出すことを防ぐ。
 */
export class EnableSystemTotp {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<SystemTotpActivation | SystemTotpActivationRejection | Error> {
    const now = this.c.var.now()

    if (!Number.isSafeInteger(now.getTime())) {
      return new Error("System clock is invalid")
    }

    const credential = await this.deps.systemTotpCredentialRepository.find(props.accountId)

    if (credential instanceof Error) {
      return credential
    }

    if (credential === null || credential.status !== "pending") {
      return Object.freeze({ kind: "rejected" as const, reason: "not_pending" as const })
    }

    const gate = await this.deps.rateLimit.recordAndCheckSecondFactor({
      accountId: props.accountId,
      now: now.getTime(),
    })

    if (gate.limited) {
      return Object.freeze({ kind: "rejected" as const, reason: "rate_limited" as const })
    }

    const secret = await decryptSystemTotpSecret(credential, props.keyMaterial)

    if (secret instanceof Error) {
      return secret
    }

    const matched = await verifySystemTotpCode({
      secret,
      code: props.code,
      now,
      lastUsedStep: null,
    })

    if (matched instanceof Error) {
      return matched
    }

    if (matched === null) {
      return Object.freeze({ kind: "rejected" as const, reason: "invalid_code" as const })
    }

    const recoveryCodes = generateSystemTotpRecoveryCodes()
    const hashes: Array<string> = []

    for (const code of recoveryCodes) {
      const hash = await hashSystemTotpRecoveryCode(code)

      if (hash instanceof Error) {
        return hash
      }

      hashes.push(hash)
    }

    const enabled = credential.enable({ step: matched.step, recoveryCodeHashes: hashes, now })

    if (enabled instanceof Error) {
      return enabled
    }

    const event = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: props.accountId,
      action: SYSTEM_AUDIT_ACTIONS.authTotpEnabled,
      targetType: "system:account",
      targetId: props.accountId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: null,
      occurredAt: now,
    })

    if (event instanceof Error) {
      return event
    }

    const written = await this.deps.systemTotpCredentialRepository.write(
      { kind: "update", previous: credential, credential: enabled },
      this.deps.systemAuditEventRepository.prepareAppend(event),
    )

    if (written instanceof ConflictError) {
      return Object.freeze({ kind: "rejected" as const, reason: "not_pending" as const })
    }

    if (written instanceof Error) {
      return written
    }

    await this.deps.rateLimit.resetSecondFactor({ accountId: props.accountId })

    return Object.freeze({ recoveryCodes })
  }
}
