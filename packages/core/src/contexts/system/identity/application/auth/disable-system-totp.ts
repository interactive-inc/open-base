import { openAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import type {
  SystemClockContext,
  SystemD1Context,
  SystemDatabaseContext,
} from "@open-base/core/lib/database/execution-context"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import { LoginRateLimitAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/login-rate-limit.adapter"
import { SystemTotpCredentialRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-totp-credential.repository"
import {
  matchSystemTotpFactor,
  type SystemTotpChangeRejection,
} from "@open-base/core/system/identity/lib/auth/match-system-totp-factor"

type Context = SystemD1Context & SystemDatabaseContext & SystemClockContext

type Props = Readonly<{ accountId: AccountId; code: string; keyMaterial: string }>

/**
 * 本人が二段階認証を無効にする。ワンタイムコードか復旧コードで本人確認し、登録と待機中の
 * ログインの challenge を消す。コードの試行はログインの 2 段目と同じ Account 単位の上限で数える。
 */
export class DisableSystemTotp {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<Readonly<{ kind: "disabled" }> | SystemTotpChangeRejection | Error> {
    const now = this.c.var.now()
    if (!Number.isSafeInteger(now.getTime())) return new Error("System clock is invalid")

    const repository = new SystemTotpCredentialRepository(this.c)
    const credential = await repository.find(props.accountId)
    if (credential instanceof Error) return credential
    if (credential === null || !credential.isActive) {
      return Object.freeze({ kind: "rejected" as const, reason: "not_enabled" as const })
    }

    const rateLimit = new LoginRateLimitAdapter(this.c)
    const gate = await rateLimit.recordAndCheckSecondFactor({ accountId: props.accountId })
    if (gate.limited)
      return Object.freeze({ kind: "rejected" as const, reason: "rate_limited" as const })

    const matched = await matchSystemTotpFactor({
      credential,
      code: props.code,
      keyMaterial: props.keyMaterial,
      now,
    })
    if (matched instanceof Error) return matched
    if (matched === null)
      return Object.freeze({ kind: "rejected" as const, reason: "invalid_code" as const })

    const event = createAuditEvent({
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
    if (event instanceof Error) return event

    const written = await repository.write(
      { kind: "delete", previous: credential },
      openAuditWriter(this.c).prepareAppend(event),
    )
    if (written instanceof Error) return written
    if (written === "conflict")
      return Object.freeze({ kind: "rejected" as const, reason: "invalid_code" as const })

    await rateLimit.resetSecondFactor({ accountId: props.accountId })

    return Object.freeze({ kind: "disabled" })
  }
}
