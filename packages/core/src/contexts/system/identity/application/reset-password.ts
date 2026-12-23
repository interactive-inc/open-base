import type { CompleteSystemPasswordResetChallengeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/complete-system-password-reset-challenge.adapter"
import type { FindSystemPasswordResetChallengeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/find-system-password-reset-challenge.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PasswordHashValue } from "@open-base/core/system/identity/domain/values/password-hash.value"
import { SystemPasswordValue } from "@open-base/core/system/identity/domain/values/system-password.value"
import {
  PasswordResetTokenInvalidApplicationError,
  PepperSecretMissingApplicationError,
  SystemAuthPersistenceApplicationError,
} from "@open-base/core/system/identity/application/errors"
import { PasswordResetTokenValue } from "@open-base/core/system/identity/domain/values/password-reset-token.value"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import type { SystemRequestAudit } from "@open-base/core/system/identity/domain/values/system-request-audit.value"

type Deps = Readonly<{
  challengeReader: FindSystemPasswordResetChallengeAdapter
  challengeWriter: CompleteSystemPasswordResetChallengeAdapter
}>

type Props = Readonly<{
  rawToken: string
  newPassword: string
  pepperSecret: string | undefined
  auditContext: SystemRequestAudit
}>

export class ResetPassword {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const now = this.c.var.now()
    const password = SystemPasswordValue.create(props.newPassword)

    if (!(password instanceof SystemPasswordValue)) {
      return new PasswordResetTokenInvalidApplicationError()
    }

    if (props.pepperSecret === undefined || props.pepperSecret === "") {
      return new PepperSecretMissingApplicationError()
    }

    const tokenHash = await new PasswordResetTokenValue({ value: props.rawToken }).hash()

    if (tokenHash instanceof Error) {
      return new PasswordResetTokenInvalidApplicationError()
    }

    const challenge = await this.deps.challengeReader.findSystemPasswordResetChallenge(
      tokenHash,
      now,
    )

    if (challenge instanceof Error) {
      return new SystemAuthPersistenceApplicationError(challenge)
    }

    if (challenge === null) {
      return new PasswordResetTokenInvalidApplicationError()
    }

    const passwordHash = await PasswordHashValue.derive(password.toString(), props.pepperSecret)

    const metadataJson = StableSystemAuditJsonValue.create({
      client_ip: props.auditContext.clientIp,
      client_name: props.auditContext.clientName,
      request_id: props.auditContext.requestId,
    })

    if (metadataJson instanceof Error) {
      return new SystemAuthPersistenceApplicationError(metadataJson)
    }

    const completed = await this.deps.challengeWriter.completeSystemPasswordResetChallenge({
      challengeId: challenge.id,
      tokenHash,
      accountId: challenge.accountId,
      identityId: challenge.identityId,
      accountTokenVersion: challenge.accountTokenVersion,
      passwordHash: passwordHash.value,
      completedAt: now,
      metadataJson: metadataJson?.toString() ?? null,
    })

    if (completed instanceof Error) {
      return new SystemAuthPersistenceApplicationError(completed)
    }

    if (completed === false) {
      return new PasswordResetTokenInvalidApplicationError()
    }

    return {
      ok: true as const,
      accountId: challenge.accountId,
      accountTokenVersion: challenge.accountTokenVersion + 1,
    }
  }
}
