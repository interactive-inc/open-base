import { SystemBootstrapTokenValue } from "@open-base/core/system/identity/domain/values/system-bootstrap-token.value"
import {
  SystemBootstrapCredentialInvalidError,
  SystemBootstrapUnavailableError,
  SystemNotFoundError,
} from "@/api/http/system/errors"
import { ReadPasskeyAccountByEmail } from "@open-base/core/system/identity/interface/queries/read-passkey-account-by-email"
import { IssuePasskeyEnrollment } from "@open-base/core/system/identity/application/issue-passkey-enrollment"
import { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter"
import { NotFoundError } from "@open-base/core/lib/errors"
import { systemFactory } from "@/api/http/system/system-factory"
import { timingSafeStringEqual } from "@open-base/core/system/identity/lib/timing-safe-string-equal"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

/** 復旧用の招待は短くする。運用者がその場で渡して使う前提。 */
const RECOVERY_LIFETIME_MILLISECONDS = 60 * 60 * 1_000

// @authorization public - 運用者が持つbootstrap secretでだけ、Accountへ復旧用のパスキー招待を発行する
export const POST = systemFactory.createHandlers(
  systemFactory.createMiddleware(async (context, next) => {
    if (SystemBootstrapTokenValue.create(context.env.BOOTSTRAP_TOKEN) === null) {
      throw new SystemNotFoundError()
    }
    await next()
  }),
  zValidator(
    "json",
    z
      .object({
        token: z.string().min(16).max(4096),
        email: z.string().trim().toLowerCase().email().min(3).max(254),
      })
      .strict(),
  ),
  async (context) => {
    const expectedToken = context.env.BOOTSTRAP_TOKEN
    if (SystemBootstrapTokenValue.create(expectedToken) === null || expectedToken === undefined) {
      throw new SystemNotFoundError()
    }
    const body = context.req.valid("json")
    if (!(await timingSafeStringEqual(body.token, expectedToken))) {
      throw new SystemBootstrapCredentialInvalidError()
    }
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemBootstrapUnavailableError()
    }

    const readPasskeyAccountByEmail = new ReadPasskeyAccountByEmail(context)
    const accountId = await readPasskeyAccountByEmail.execute({ email: body.email })
    if (accountId instanceof Error) {
      throw new SystemBootstrapUnavailableError()
    }
    if (accountId === null) {
      throw new SystemNotFoundError()
    }
    const issuePasskeyEnrollment = new IssuePasskeyEnrollment(context, {
      enrollments: new SystemPasskeyEnrollmentAdapter(context),
    })
    const enrollment = await issuePasskeyEnrollment.execute({
      accountId,
      reason: "recovery",
      issuedByAccountId: null,
      now,
      lifetimeMilliseconds: RECOVERY_LIFETIME_MILLISECONDS,
    })
    if (enrollment instanceof NotFoundError) {
      throw new SystemNotFoundError()
    }
    if (enrollment instanceof Error) {
      throw new SystemBootstrapUnavailableError()
    }

    return context.json(
      {
        account_id: accountId,
        token: enrollment.token,
        expires_at: enrollment.expiresAt.toISOString(),
      },
      201,
    )
  },
)
