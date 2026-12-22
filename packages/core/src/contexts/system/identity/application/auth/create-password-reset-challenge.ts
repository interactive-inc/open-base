import type { CreateSystemPasswordResetChallengeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/create-system-password-reset-challenge.adapter"
import type { PasswordResetEmailAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/password-reset-email.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PasswordResetRequestApplicationError } from "@open-base/core/system/identity/application/errors"
import { hashPasswordResetToken } from "@open-base/core/system/identity/lib/auth/hash-password-reset-token"
import { generateOpaqueToken } from "@open-base/core/system/identity/lib/auth/generate-opaque-token"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import type {
  SystemEmailContext,
  SystemRequestAudit,
} from "@open-base/core/system/identity/interface/ports/system-context"

type Recipient = Readonly<{
  accountId: string
  identityId: string
  email: string
}>

type Deps = Readonly<{
  challenges: CreateSystemPasswordResetChallengeAdapter
  emails: PasswordResetEmailAdapter
}>

type Props = Readonly<{
  origin: string
  recipient: Recipient | null
  auditContext: SystemRequestAudit
  /** 配備のメールの送信の設定。 */
  mail: SystemEmailContext
  /** 応答の後も処理を継続させる。受け取るtaskは失敗してもrejectしない。 */
  runAfterResponse: (task: Promise<void>) => void
}>

/**
 * パスワード再設定チャレンジを作成する。
 *
 * Accountの実在を応答時間から推測させないため、チャレンジの保存とメール送信は応答の後に行い、
 * 実在しない宛先と同じ経路で即座に受付結果を返す。
 */
export class CreatePasswordResetChallenge {
  static readonly featureId = "00450024"

  private readonly tokenLifetimeMilliseconds = 60 * 60 * 1000

  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<{ ok: true }> {
    if (props.recipient !== null) {
      props.runAfterResponse(this.issueSafely(props, props.recipient))
    }

    return { ok: true as const }
  }

  private async issueSafely(props: Props, recipient: Recipient): Promise<void> {
    try {
      const result = await this.issue(props, recipient)

      if (result instanceof Error) {
        console.error("[password-reset] failed to issue challenge.")
      }
    } catch {
      console.error("[password-reset] failed to issue challenge.")
    }
  }

  private async issue(props: Props, recipient: Recipient): Promise<void | Error> {
    const now = this.c.var.now()
    const rawToken = generateOpaqueToken()
    const tokenHash = await hashPasswordResetToken(rawToken)

    if (tokenHash instanceof Error) {
      return new PasswordResetRequestApplicationError(tokenHash)
    }

    const metadataJson = StableSystemAuditJsonValue.create({
      client_ip: props.auditContext.clientIp,
      client_name: props.auditContext.clientName,
      request_id: props.auditContext.requestId,
    })

    if (metadataJson instanceof Error) {
      return new PasswordResetRequestApplicationError(metadataJson)
    }

    const writeResult = await this.deps.challenges.createSystemPasswordResetChallenge({
      actorAccountId: null,
      id: this.c.var.uuid(),
      tokenHash,
      accountId: recipient.accountId,
      identityId: recipient.identityId,
      createdAt: now,
      expiresAt: new Date(now.getTime() + this.tokenLifetimeMilliseconds),
      metadataJson: metadataJson?.toString() ?? null,
    })

    if (writeResult instanceof Error) {
      return new PasswordResetRequestApplicationError(writeResult)
    }

    const emailResult = await this.deps.emails.send(props.mail, {
      to: recipient.email,
      origin: props.origin,
      token: rawToken,
    })

    if (emailResult instanceof Error) {
      console.error("[password-reset-email] failed to send.")
    }
  }
}
