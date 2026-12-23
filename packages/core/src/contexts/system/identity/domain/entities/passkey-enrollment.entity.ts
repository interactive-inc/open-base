import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"

type Props = Readonly<{
  id: string
  accountId: AccountIdValue["value"]
  identityId: IdentityIdValue["value"]
  /** 本人へ渡したtokenのhash。tokenそのものは保存しない。 */
  tokenHash: string
  reason: "bootstrap" | "provisioning" | "reissue" | "recovery"
  issuedByAccountId: AccountIdValue["value"] | null
  createdAt: Date
  expiresAt: Date
}>

/** 既存のパスキーIdentityへ、パスキーを一度だけ登録させる招待。 */
export class PasskeyEnrollmentEntity {
  private static readonly DEFAULT_LIFETIME_MILLISECONDS = 72 * 60 * 60 * 1_000

  readonly id
  readonly accountId
  readonly identityId
  readonly tokenHash
  readonly reason
  readonly issuedByAccountId
  readonly createdAt
  readonly expiresAt

  private constructor(props: Props) {
    this.id = props.id
    this.accountId = props.accountId
    this.identityId = props.identityId
    this.tokenHash = props.tokenHash
    this.reason = props.reason
    this.issuedByAccountId = props.issuedByAccountId
    this.createdAt = props.createdAt
    this.expiresAt = props.expiresAt
    Object.freeze(this)
  }

  /** 新しい招待。tokenは発行したこの一度だけ返し、招待にはhashだけを持たせる。 */
  static async issue(
    input: Omit<Props, "tokenHash" | "createdAt" | "expiresAt"> &
      Readonly<{ now: Date; lifetimeMilliseconds?: number }>,
  ) {
    const lifetime =
      input.lifetimeMilliseconds ?? PasskeyEnrollmentEntity.DEFAULT_LIFETIME_MILLISECONDS

    if (
      !Number.isSafeInteger(input.now.getTime()) ||
      !Number.isSafeInteger(lifetime) ||
      lifetime <= 0
    ) {
      return new Error("passkey enrollment time is invalid")
    }

    const secret = SystemSecretValue.generate()

    if (secret instanceof Error) {
      return secret
    }

    const tokenHash = await secret.hash()

    if (tokenHash instanceof Error) {
      return tokenHash
    }

    return Object.freeze({
      token: secret.toString(),
      enrollment: new PasskeyEnrollmentEntity({
        id: input.id,
        accountId: input.accountId,
        identityId: input.identityId,
        tokenHash,
        reason: input.reason,
        issuedByAccountId: input.issuedByAccountId,
        createdAt: input.now,
        expiresAt: new Date(input.now.getTime() + lifetime),
      }),
    })
  }

  /** 発行の監査。招待と同じbatchで残す。 */
  toAuditEvent(eventId: string): SystemAuditEventValue | Error {
    const metadata = StableSystemAuditJsonValue.create({
      reason: this.reason,
      expires_at: this.expiresAt.toISOString(),
    })

    if (metadata === null || metadata instanceof Error) {
      return metadata ?? new Error("passkey enrollment audit is empty")
    }

    return SystemAuditEventValue.create(eventId, {
      actorAccountId: this.issuedByAccountId,
      action: new SystemAuditActionValue({ name: "authPasskeyEnrollmentIssued" }).value,
      targetType: "system:account",
      targetId: this.accountId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: metadata.toString(),
      occurredAt: this.createdAt,
    })
  }
}
