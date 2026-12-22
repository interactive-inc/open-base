import { ConflictError } from "@open-base/core/lib/errors"
import type { SystemTotpCredentialRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-totp-credential.repository"
import type { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import {
  matchSystemTotpFactor,
  type SystemTotpChangeRejection,
} from "@open-base/core/system/identity/lib/auth/match-system-totp-factor"
import { generateSystemTotpRecoveryCodes } from "@open-base/core/system/identity/lib/auth/generate-system-totp-recovery-codes"
import { hashSystemTotpRecoveryCode } from "@open-base/core/system/identity/lib/auth/hash-system-totp-recovery-code"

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

/**
 * 復旧コードをすべて作り直し、新しいコードを一度だけ返す。古いコードは使えなくなる。
 * 本人確認は無効化と同じく、ワンタイムコードか（残っていれば）復旧コードで行う。
 */
export class RegenerateSystemTotpRecoveryCodes {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<
    Readonly<{ recoveryCodes: ReadonlyArray<string> }> | SystemTotpChangeRejection | Error
  > {
    const now = this.c.var.now()

    if (!Number.isSafeInteger(now.getTime())) {
      return new Error("System clock is invalid")
    }

    const credential = await this.deps.systemTotpCredentialRepository.find(props.accountId)

    if (credential instanceof Error) {
      return credential
    }

    if (credential === null || !credential.isActive) {
      return Object.freeze({ kind: "rejected" as const, reason: "not_enabled" as const })
    }

    const gate = await this.deps.rateLimit.recordAndCheckSecondFactor({
      accountId: props.accountId,
      now: now.getTime(),
    })

    if (gate.limited) {
      return Object.freeze({ kind: "rejected" as const, reason: "rate_limited" as const })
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

    const replaced = matched.credential.replaceRecoveryCodes(hashes, now)

    if (replaced instanceof Error) {
      return replaced
    }

    const event = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: props.accountId,
      action: SYSTEM_AUDIT_ACTIONS.authTotpRecoveryCodesRegenerated,
      targetType: "system:account",
      targetId: props.accountId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: JSON.stringify({ method: matched.method }),
      occurredAt: now,
    })

    if (event instanceof Error) {
      return event
    }

    const written = await this.deps.systemTotpCredentialRepository.write(
      { kind: "update", previous: credential, credential: replaced },
      this.deps.systemAuditEventRepository.prepareAppend(event),
    )

    if (written instanceof ConflictError) {
      return Object.freeze({ kind: "rejected" as const, reason: "invalid_code" as const })
    }

    if (written instanceof Error) {
      return written
    }

    await this.deps.rateLimit.resetSecondFactor({ accountId: props.accountId })

    return Object.freeze({ recoveryCodes })
  }
}
