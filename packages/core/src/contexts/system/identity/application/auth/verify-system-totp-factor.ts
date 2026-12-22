import { ConflictError } from "@open-base/core/lib/errors"
import type { SystemTotpCredentialRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-totp-credential.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { matchSystemTotpFactor } from "@open-base/core/system/identity/lib/auth/match-system-totp-factor"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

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
}>

type Props = Readonly<{ accountId: AccountId; code: string | null; keyMaterial: string }>

type SystemTotpFactorVerification =
  | Readonly<{ kind: "not_enabled" }>
  | Readonly<{ kind: "verified"; method: "totp" | "recovery_code" }>
  | Readonly<{ kind: "rejected"; reason: "code_required" | "invalid_code" | "rate_limited" }>

/**
 * パスワードを確かめた後、challenge を挟まずに同じ request で二段階目を確かめる。
 * 二段階認証が無効な Account は `not_enabled` を返し、呼び出し側はパスワードだけで進めてよい。
 * 一致したコードは使用済みとして保存し、同じコードを使い回せないようにする。
 */
export class VerifySystemTotpFactor {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<SystemTotpFactorVerification | Error> {
    const now = this.c.var.now()

    if (!Number.isSafeInteger(now.getTime())) {
      return new Error("System clock is invalid")
    }

    const credential = await this.deps.systemTotpCredentialRepository.find(props.accountId)

    if (credential instanceof Error) {
      return credential
    }

    if (credential === null || !credential.isActive) {
      return Object.freeze({ kind: "not_enabled" as const })
    }

    if (props.code === null) {
      return Object.freeze({ kind: "rejected" as const, reason: "code_required" as const })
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

    const written = await this.deps.systemTotpCredentialRepository.write(
      { kind: "update", previous: credential, credential: matched.credential },
      [],
    )

    if (written instanceof ConflictError) {
      return Object.freeze({ kind: "rejected" as const, reason: "invalid_code" as const })
    }

    if (written instanceof Error) {
      return written
    }

    await this.deps.rateLimit.resetSecondFactor({ accountId: props.accountId })

    return Object.freeze({ kind: "verified" as const, method: matched.method })
  }
}
