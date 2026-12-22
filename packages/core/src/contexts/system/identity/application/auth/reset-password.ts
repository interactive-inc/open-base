import type { CompleteSystemPasswordResetChallengeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/complete-system-password-reset-challenge.adapter"
import type { FindSystemPasswordResetChallengeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/find-system-password-reset-challenge.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { hashPassword } from "@open-base/core/system/identity/lib/auth/hash-password"
import { SystemPasswordValue } from "@open-base/core/system/identity/domain/values/auth/system-password.value"
import {
  PasswordResetTokenInvalidApplicationError,
  PepperSecretMissingApplicationError,
  SystemAuthPersistenceApplicationError,
} from "@open-base/core/system/identity/application/errors"
import { hashPasswordResetToken } from "@open-base/core/system/identity/lib/auth/hash-password-reset-token"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import type { SystemRequestAudit } from "@open-base/core/system/identity/interface/ports/system-context"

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
  static readonly featureId = "00450023"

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

    const tokenHash = await hashPasswordResetToken(props.rawToken)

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

    const passwordHash = await hashPassword(password.toString(), props.pepperSecret)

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
      passwordHash,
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
