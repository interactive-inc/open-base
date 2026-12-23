import { CompleteSystemPasswordResetChallengeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/complete-system-password-reset-challenge.adapter"
import { FindSystemPasswordResetChallengeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/find-system-password-reset-challenge.adapter"
import { LoginRateLimitAdapter } from "@open-base/core/system/identity/infrastructure/adapters/login-rate-limit.adapter"
import { AcceptPasswordResetRequest } from "@open-base/core/system/identity/application/accept-password-reset-request"
import { CreatePasswordResetChallenge } from "@open-base/core/system/identity/application/create-password-reset-challenge"
import { ResetPassword } from "@open-base/core/system/identity/application/reset-password"
import { PasswordResetRequestApplicationError } from "@open-base/core/system/identity/application/errors"
import { CreateSystemPasswordResetChallengeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/create-system-password-reset-challenge.adapter"
import { PasswordResetEmailAdapter } from "@open-base/core/system/identity/infrastructure/adapters/password-reset-email.adapter"
import { FindSystemPasswordResetRecipientAdapter } from "@open-base/core/system/identity/infrastructure/adapters/find-system-password-reset-recipient.adapter"
import { systemFactory } from "@/api/http/system/system-factory"
import { SystemApplicationError, SystemInternalServerError } from "@/api/http/system/errors"
import { ApplicationError } from "@open-base/core/system/identity/application/errors"
import { passwordResetInputSchema } from "@/api/http/system/password-reset-input"
import { passwordResetRequestInputSchema } from "@/api/http/system/password-reset-request-input"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

/** 副作用の完了だけを伝える応答。 */
const zAppAuthAcknowledgement = z.object({
  item: z.object({ ok: z.literal(true) }),
})

/** パスワード再設定メールの受付。 */
// @authorization public - Accountの実在を漏らさず常に同じ受付結果を返す
export const POST = systemFactory.createHandlers(
  zValidator("json", passwordResetRequestInputSchema),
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
      challenges: new CreateSystemPasswordResetChallengeAdapter(c),
      emails: new PasswordResetEmailAdapter(c),
    })
    const requestOutcome = await createPasswordResetChallenge.execute({
      origin: new URL(c.req.url).origin,
      recipient,
      auditContext: c.var.auditContext,
      mail: c,
      runAfterResponse: (task) => {
        try {
          c.executionCtx.waitUntil(task)
        } catch {
          // ExecutionContextの無い実行環境ではtaskをそのまま継続させる。taskはrejectしない。
          return
        }
      },
    })

    return c.json(zAppAuthAcknowledgement.parse({ item: requestOutcome }))
  },
)

/** raw tokenを消費し、password変更と全Session失効を不可分に行う。 */
// @authorization public - challenge possessionを認証要素とし、拒否理由は同じ応答へ畳む
export const PATCH = systemFactory.createHandlers(
  zValidator("json", passwordResetInputSchema),
  async (c) => {
    const body = c.req.valid("json")
    const challengeReader = new FindSystemPasswordResetChallengeAdapter(c)
    const challengeWriter = new CompleteSystemPasswordResetChallengeAdapter(c)
    const resetPassword = new ResetPassword(c, {
      challengeReader,
      challengeWriter,
    })
    const completionOutcome = await resetPassword.execute({
      pepperSecret: c.env.PEPPER_SECRET,
      auditContext: c.var.auditContext,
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
