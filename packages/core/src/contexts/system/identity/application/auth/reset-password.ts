import type { PasswordResetTokenHash } from "@open-base/core/system/identity/lib/authentication/password-reset-token-hash"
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

type SystemPasswordResetChallenge = Readonly<{
  id: string
  accountId: string
  identityId: string
  accountTokenVersion: number
}>

type Request = Readonly<{
  challengeId: string
  tokenHash: PasswordResetTokenHash
  accountId: string
  identityId: string
  accountTokenVersion: number
  passwordHash: string
  completedAt: Date
  metadataJson: string | null
}>

type Deps = Readonly<{
  challengeReader: Readonly<{
    findSystemPasswordResetChallenge: (
      tokenHash: PasswordResetTokenHash,
      now: Date,
    ) => Promise<SystemPasswordResetChallenge | null | Error>
  }>
  challengeWriter: Readonly<{
    completeSystemPasswordResetChallenge: (props: Request) => Promise<boolean | Error>
  }>
  pepperSecret: string | undefined
  auditContext: SystemRequestAudit
}>

type Props = Readonly<{
  rawToken: string
  newPassword: string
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

    if (this.deps.pepperSecret === undefined || this.deps.pepperSecret === "") {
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

    const passwordHash = await hashPassword(password.toString(), this.deps.pepperSecret)

    const metadataJson = StableSystemAuditJsonValue.create({
      client_ip: this.deps.auditContext.clientIp,
      client_name: this.deps.auditContext.clientName,
      request_id: this.deps.auditContext.requestId,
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
