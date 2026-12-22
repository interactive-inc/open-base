import { ConflictError } from "@open-base/core/lib/errors"
import type { SystemTotpCredentialRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-totp-credential.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemTotpCredentialEntity } from "@open-base/core/system/identity/domain/entities/system-totp-credential.entity"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { SystemTotpSecretCipher } from "@open-base/core/system/identity/lib/auth/system-totp-secret-cipher"
import { buildSystemTotpKeyUri } from "@open-base/core/system/identity/lib/auth/build-system-totp-key-uri"
import { generateSystemTotpSecret } from "@open-base/core/system/identity/lib/auth/generate-system-totp-secret"

type Deps = Readonly<{
  systemTotpCredentialRepository: SystemTotpCredentialRepository
}>

type Props = Readonly<{
  accountId: AccountId
  /** 秘密鍵を暗号化する鍵の素材。製品が secret から渡し、System は保存しない。 */
  keyMaterial: string
  issuer: string
  accountName: string
}>

type SystemTotpEnrollment = Readonly<{ secret: string; keyUri: string }>

type SystemTotpEnrollmentRejection = Readonly<{
  kind: "rejected"
  reason: "already_enabled"
}>

/**
 * 認証アプリへの登録を始める。新しい秘密鍵を作って `pending` で保存し、認証アプリへ渡す
 * 秘密鍵と URI を一度だけ返す。有効な登録があるときは上書きしない（無効化してからやり直す）。
 */
export class BeginSystemTotpEnrollment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<SystemTotpEnrollment | SystemTotpEnrollmentRejection | Error> {
    const now = this.c.var.now()

    if (!Number.isSafeInteger(now.getTime())) {
      return new Error("System clock is invalid")
    }

    const current = await this.deps.systemTotpCredentialRepository.find(props.accountId)

    if (current instanceof Error) {
      return current
    }

    if (current?.isActive === true) {
      return Object.freeze({ kind: "rejected" as const, reason: "already_enabled" as const })
    }

    const cipher = await SystemTotpSecretCipher.open(props.keyMaterial)

    if (cipher instanceof Error) {
      return cipher
    }

    const secret = generateSystemTotpSecret()
    const secretCiphertext = await cipher.encrypt(secret, props.accountId)

    if (secretCiphertext instanceof Error) {
      return secretCiphertext
    }

    const credential = SystemTotpCredentialEntity.begin({
      accountId: props.accountId,
      secretCiphertext,
      now,
    })

    if (credential instanceof Error) {
      return credential
    }

    const written = await this.deps.systemTotpCredentialRepository.write(
      { kind: "begin", credential },
      [],
    )

    if (written instanceof ConflictError) {
      return Object.freeze({ kind: "rejected" as const, reason: "already_enabled" as const })
    }

    if (written instanceof Error) {
      return written
    }

    return Object.freeze({
      secret,
      keyUri: buildSystemTotpKeyUri({
        secret,
        issuer: props.issuer,
        accountName: props.accountName,
      }),
    })
  }
}
