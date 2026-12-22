import { CompleteSystemPasswordResetChallengeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/complete-system-password-reset-challenge.adapter"
import { FindSystemPasswordResetChallengeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/find-system-password-reset-challenge.adapter"
import { LoginRateLimitAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/login-rate-limit.adapter"
import { AcceptPasswordResetRequest } from "@open-base/core/system/identity/application/auth/accept-password-reset-request"
import { CreatePasswordResetChallenge } from "@open-base/core/system/identity/application/auth/create-password-reset-challenge"
import { ResetPassword } from "@open-base/core/system/identity/application/auth/reset-password"
import { PasswordResetRequestApplicationError } from "@open-base/core/system/identity/application/errors"
import { EmailValue } from "@open-base/core/system/identity/domain/values/identity/email.value"
import { identitySubjectSchema } from "@open-base/core/system/identity/lib/authentication/identity-subject"
import { CreateSystemPasswordResetChallengeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/create-system-password-reset-challenge.adapter"
import { PasswordResetEmailAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/password-reset-email.adapter"
import { FindSystemPasswordResetRecipientAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/find-system-password-reset-recipient.adapter"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { SystemApplicationError, SystemInternalServerError } from "@/lib/system/errors"
import { zAppAuthAcknowledgement } from "@/lib/system/models/auth"
import { ApplicationError } from "@open-base/core/system/identity/application/errors"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

/** パスワード再設定メールの受付。 */
// @authorization public - Accountの実在を漏らさず常に同じ受付結果を返す
export const POST = systemFactory.createHandlers(
  zValidator(
    "json",
    z.object({
      email: EmailValue.schema.pipe(identitySubjectSchema),
    }),
  ),
  async (c) => {
    const body = c.req.valid("json")
    const clientIp = c.req.header("CF-Connecting-IP") ?? c.req.header("X-Forwarded-For") ?? null
    const rateLimit = new LoginRateLimitAdapter(c)
    const acceptPasswordResetRequest = new AcceptPasswordResetRequest(c, {
      rateLimit,
    })
    const accepted = await acceptPasswordResetRequest.execute({
      email: body.email,
      clientIp,
    })
    let recipient = null
    if (accepted) {
      const findSystemPasswordResetRecipientAdapter = new FindSystemPasswordResetRecipientAdapter(c)
      recipient = await findSystemPasswordResetRecipientAdapter.findSystemPasswordResetRecipient(
        body.email,
      )
    }
    if (recipient instanceof Error) {
      const error = new PasswordResetRequestApplicationError(recipient)
      throw new SystemApplicationError(error)
    }

    const createPasswordResetChallenge = new CreatePasswordResetChallenge(c, {
      auditContext: c.var.auditContext,
      createChallenge: (props) => {
        const challengeAdapter = new CreateSystemPasswordResetChallengeAdapter(c)
        return challengeAdapter.createSystemPasswordResetChallenge(props)
      },
      sendEmail: (props) => {
        const emailAdapter = new PasswordResetEmailAdapter(c)
        return emailAdapter.send(c, props)
      },
      runAfterResponse: (task) => {
        try {
          c.executionCtx.waitUntil(task)
        } catch {
          // ExecutionContextの無い実行環境ではtaskをそのまま継続させる。taskはrejectしない。
          return
        }
      },
    })
    const requestOutcome = await createPasswordResetChallenge.execute({
      origin: new URL(c.req.url).origin,
      recipient,
    })

    return c.json(zAppAuthAcknowledgement.parse({ item: requestOutcome }))
  },
)

/** raw tokenを消費し、password変更と全Session失効を不可分に行う。 */
// @authorization public - challenge possessionを認証要素とし、拒否理由は同じ応答へ畳む
export const PATCH = systemFactory.createHandlers(
  zValidator(
    "json",
    z.object({
      token: z.string().regex(/^[a-f0-9]{64}$/),
      new_password: z.string().min(12).max(200),
    }),
  ),
  async (c) => {
    const body = c.req.valid("json")
    const challengeReader = new FindSystemPasswordResetChallengeAdapter(c)
    const challengeWriter = new CompleteSystemPasswordResetChallengeAdapter(c)
    const resetPassword = new ResetPassword(c, {
      pepperSecret: c.env.PEPPER_SECRET,
      auditContext: c.var.auditContext,
      challengeReader,
      challengeWriter,
    })
    const completionOutcome = await resetPassword.execute({
      rawToken: body.token,
      newPassword: body.new_password,
    })

    if (completionOutcome instanceof Error) {
      if (completionOutcome instanceof ApplicationError) {
        throw new SystemApplicationError(completionOutcome)
      }

      throw new SystemInternalServerError(completionOutcome)
    }

    return c.json(zAppAuthAcknowledgement.parse({ item: completionOutcome }))
  },
)
