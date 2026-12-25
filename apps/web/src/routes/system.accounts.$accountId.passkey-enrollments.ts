import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import {
  SystemAccountNotFoundError,
  SystemForbiddenError,
  SystemIdentityUnavailableError,
} from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { IssuePasskeyEnrollment } from "@open-base/core/system/identity/application/issue-passkey-enrollment"
import { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter"
import { ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import { systemFactory } from "@/api/http/system/system-factory"

// @authorization permission iam:write - 再認証した、相手の権限を全て持つ管理者が、パスキーを失くしたAccountへ招待を発行し直す
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  async (context) => {
    if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:write")) {
      throw new SystemForbiddenError()
    }
    const accountId = context.req.param("accountId")
    if (!AccountIdValue.isValid(accountId)) {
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
      accountId: accountId,
      reason: "reissue",
      issuedByAccountId: context.var.userId,
      now,
    })
    if (enrollment instanceof NotFoundError) {
      throw new SystemAccountNotFoundError()
    }
    if (enrollment instanceof ForbiddenError) {
      throw new SystemForbiddenError()
    }
    if (enrollment instanceof Error) {
      throw new SystemIdentityUnavailableError()
    }

    return context.json(
      {
        account_id: accountId,
        identity_id: enrollment.identityId,
        token: enrollment.token,
        expires_at: enrollment.expiresAt.toISOString(),
      },
      201,
    )
  },
)
