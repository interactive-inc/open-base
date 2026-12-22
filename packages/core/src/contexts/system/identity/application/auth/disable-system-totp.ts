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
 * 本人が二段階認証を無効にする。ワンタイムコードか復旧コードで本人確認し、登録と待機中の
 * ログインの challenge を消す。コードの試行はログインの 2 段目と同じ Account 単位の上限で数える。
 */
export class DisableSystemTotp {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<Readonly<{ kind: "disabled" }> | SystemTotpChangeRejection | Error> {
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

    const event = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: props.accountId,
      action: SYSTEM_AUDIT_ACTIONS.authTotpDisabled,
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
      { kind: "delete", previous: credential },
      this.deps.systemAuditEventRepository.prepareAppend(event),
    )

    if (written instanceof ConflictError) {
      return Object.freeze({ kind: "rejected" as const, reason: "invalid_code" as const })
    }

    if (written instanceof Error) {
      return written
    }

    await this.deps.rateLimit.resetSecondFactor({ accountId: props.accountId })

    return Object.freeze({ kind: "disabled" })
  }
}
