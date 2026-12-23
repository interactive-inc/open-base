import { createAuditEvent } from "@open-base/core/system/audit/lib/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/system-audit-action"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/system-principal-secret-service"
import type { AccountId } from "@open-base/core/system/identity/lib/account-id"
import type { IdentityId } from "@open-base/core/system/identity/lib/identity-id"

const DEFAULT_LIFETIME_MILLISECONDS = 72 * 60 * 60 * 1_000

export type PasskeyEnrollmentReason = "bootstrap" | "provisioning" | "reissue" | "recovery"

type Props = Readonly<{
  id: string
  auditEventId: string
  accountId: AccountId
  identityId: IdentityId
  reason: PasskeyEnrollmentReason
  issuedByAccountId: AccountId | null
  now: Date
  lifetimeMilliseconds?: number
}>

/** パスキー招待のtoken、期限、発行の監査を決める。保存する側にはtokenのhashだけを渡す。 */
export async function createPasskeyEnrollmentIssue(props: Props) {
  const lifetime = props.lifetimeMilliseconds ?? DEFAULT_LIFETIME_MILLISECONDS

  if (
    !Number.isSafeInteger(props.now.getTime()) ||
    !Number.isSafeInteger(lifetime) ||
    lifetime <= 0
  ) {
    return new Error("passkey enrollment time is invalid")
  }

  const secrets = new SystemPrincipalSecretService()
  const token = secrets.generateRawSecret()

  if (token instanceof Error) {
    return token
  }

  const tokenHash = await secrets.hashRawSecret(token)

  if (tokenHash instanceof Error) {
    return tokenHash
  }

  const expiresAt = new Date(props.now.getTime() + lifetime)

  const metadata = StableSystemAuditJsonValue.create({
    reason: props.reason,
    expires_at: expiresAt.toISOString(),
  })

  if (metadata === null || metadata instanceof Error) {
    return metadata ?? new Error("passkey enrollment audit is empty")
  }

  const audit = createAuditEvent(props.auditEventId, {
    actorAccountId: props.issuedByAccountId,
    action: SYSTEM_AUDIT_ACTIONS.authPasskeyEnrollmentIssued,
    targetType: "system:account",
    targetId: props.accountId,
    outcome: "succeeded",
    reasonCode: null,
    authorizationJson: null,
    beforeJson: null,
    afterJson: null,
    metadataJson: metadata.toString(),
    occurredAt: props.now,
  })

  if (audit instanceof Error) {
    return audit
  }

  return Object.freeze({
    token,
    expiresAt,
    issue: Object.freeze({
      id: props.id,
      accountId: props.accountId,
      identityId: props.identityId,
      tokenHash,
      reason: props.reason,
      issuedByAccountId: props.issuedByAccountId,
      createdAt: props.now,
      expiresAt,
      audit,
    }),
  })
}
