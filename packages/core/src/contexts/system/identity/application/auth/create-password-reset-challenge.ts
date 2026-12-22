import type { PasswordResetTokenHash } from "@open-base/core/system/identity/lib/authentication/password-reset-token-hash"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PasswordResetRequestApplicationError } from "@open-base/core/system/identity/application/errors"
import { hashPasswordResetToken } from "@open-base/core/system/identity/lib/auth/hash-password-reset-token"
import { generateOpaqueToken } from "@open-base/core/system/identity/lib/auth/generate-opaque-token"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import type { SystemRequestAudit } from "@open-base/core/system/identity/interface/ports/system-context"

type Request = Readonly<{
  actorAccountId: string | null
  id: string
  tokenHash: PasswordResetTokenHash
  accountId: string
  identityId: string
  createdAt: Date
  expiresAt: Date
  metadataJson: string | null
}>

type SendProps = Readonly<{
  origin: string
  token: string
  to: string
}>

type Recipient = Readonly<{
  accountId: string
  identityId: string
  email: string
}>

type Props = Readonly<{
  origin: string
  recipient: Recipient | null
}>

type Deps = Readonly<{
  auditContext: SystemRequestAudit
  createChallenge: (props: Request) => Promise<void | Error>
  sendEmail: (props: SendProps) => Promise<"sent" | "skipped" | Error>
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
      this.deps.runAfterResponse(this.issueSafely(props.origin, props.recipient))
    }

    return { ok: true as const }
  }

  private async issueSafely(origin: string, recipient: Recipient): Promise<void> {
    try {
      const result = await this.issue(origin, recipient)

      if (result instanceof Error) {
        console.error("[password-reset] failed to issue challenge.")
      }
    } catch {
      console.error("[password-reset] failed to issue challenge.")
    }
  }

  private async issue(origin: string, recipient: Recipient): Promise<void | Error> {
    const now = this.c.var.now()
    const rawToken = generateOpaqueToken()
    const tokenHash = await hashPasswordResetToken(rawToken)

    if (tokenHash instanceof Error) {
      return new PasswordResetRequestApplicationError(tokenHash)
    }

    const metadataJson = StableSystemAuditJsonValue.create({
      client_ip: this.deps.auditContext.clientIp,
      client_name: this.deps.auditContext.clientName,
      request_id: this.deps.auditContext.requestId,
    })

    if (metadataJson instanceof Error) {
      return new PasswordResetRequestApplicationError(metadataJson)
    }

    const writeResult = await this.deps.createChallenge({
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

    const emailResult = await this.deps.sendEmail({
      to: recipient.email,
      origin,
      token: rawToken,
    })

    if (emailResult instanceof Error) {
      console.error("[password-reset-email] failed to send.")
    }
  }
}
