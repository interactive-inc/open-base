import type { SystemTotpLoginChallengeRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-totp-login-challenge.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemTotpLoginChallengeEntity } from "@open-base/core/system/identity/domain/entities/system-totp-login-challenge.entity"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { generateOpaqueToken } from "@open-base/core/system/identity/lib/auth/generate-opaque-token"
import { systemLoginCodeHash } from "@open-base/core/system/identity/lib/auth/system-login-code-hash"

type SystemTotpLoginChallengeIssue = Readonly<{
  challenge: string
  expiresInSeconds: number
}>

type Deps = Readonly<{
  systemTotpLoginChallengeRepository: SystemTotpLoginChallengeRepository
}>

type Props = Readonly<{ accountId: AccountId; tokenVersion: number }>

/**
 * パスワードを確かめた Account に、ワンタイムコードを待つ短命の challenge を発行する。
 * challenge は発行時の失効世代へ結び付け、その間にパスワードの再設定などで世代が進めば使えない。
 */
export class CreateSystemTotpLoginChallenge {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<SystemTotpLoginChallengeIssue | Error> {
    const now = this.c.var.now()

    if (!Number.isSafeInteger(now.getTime())) {
      return new Error("System clock is invalid")
    }

    const challenge = generateOpaqueToken()
    const challengeHash = await systemLoginCodeHash(challenge)

    if (challengeHash instanceof Error) {
      return challengeHash
    }

    const issued = SystemTotpLoginChallengeEntity.issue({
      challengeHash,
      accountId: props.accountId,
      tokenVersion: props.tokenVersion,
      now,
    })

    if (issued instanceof Error) {
      return issued
    }

    const created = await this.deps.systemTotpLoginChallengeRepository.create(issued)

    if (created instanceof Error) {
      return created
    }

    return Object.freeze({
      challenge,
      expiresInSeconds: SystemTotpLoginChallengeEntity.TTL_SECONDS,
    })
  }
}
