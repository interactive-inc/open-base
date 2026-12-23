import {
  SystemAccountNotFoundError,
  SystemForbiddenError,
  SystemIdentityUnavailableError,
  SystemInvalidSessionError,
} from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { IssuePasskeyEnrollment } from "@open-base/core/system/identity/application/issue-passkey-enrollment"
import { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter"
import { NotFoundError } from "@open-base/core/lib/errors"
import { systemFactory } from "@/api/http/system/system-factory"
import { z } from "zod"

const zAccountId = z.uuid().lowercase().brand<"AccountId">()

// @authorization permission iam:write - 再認証した管理者が、パスキーを失くしたAccountへ招待を発行し直す
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  async (context) => {
    if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:write")) {
      throw new SystemForbiddenError()
    }
    const actorAccountId = zAccountId.safeParse(context.var.userId)
    if (!actorAccountId.success) {
      throw new SystemInvalidSessionError()
    }
    const accountId = zAccountId.safeParse(context.req.param("accountId"))
    if (!accountId.success) {
      throw new SystemAccountNotFoundError()
    }
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemIdentityUnavailableError()
    }

    const issuePasskeyEnrollment = new IssuePasskeyEnrollment(context, {
      enrollments: new SystemPasskeyEnrollmentAdapter(context),
    })
    const enrollment = await issuePasskeyEnrollment.execute({
      accountId: accountId.data,
      reason: "reissue",
      issuedByAccountId: actorAccountId.data,
      now,
    })
    if (enrollment instanceof NotFoundError) {
      throw new SystemAccountNotFoundError()
    }
    if (enrollment instanceof Error) {
      throw new SystemIdentityUnavailableError()
    }

    return context.json(
      {
        account_id: accountId.data,
        identity_id: enrollment.identityId,
        token: enrollment.token,
        expires_at: enrollment.expiresAt.toISOString(),
      },
      201,
    )
  },
)
