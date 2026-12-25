import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ForbiddenError, UnavailableError } from "@open-base/core/lib/errors"
import { AuthorizeHumanOperation } from "@open-base/core/system/authorization/interface/queries/authorize-human-operation"
import type { ReviewSession } from "@open-base/core/talent/review/domain/values/review-session.value"
import { REVIEW_PERMISSION_KEYS } from "@open-base/core/talent/review/permissions"

/**
 * 評価を読み書きする人。在籍している従業員で、操作の権限か `system:admin` を持つ人に限る。判断は人の記録として残るので、
 * 人の主体が確かめられなければ断る。`system:admin` は評価の権限を全て持つものとして渡すが、判断の資格の代わりにはならない。
 * 確かめた条件は、読み書きと同じバッチにも並べる。
 */
export async function requireReviewAccess(
  c: Context<HonoEnv>,
  permission: (typeof REVIEW_PERMISSION_KEYS)[number],
) {
  const authentication = c.var.bearerReadAuthentication
  if (authentication === undefined) {
    throw new ForbiddenError("human_session_required")
  }
  const isAdmin = c.var.session?.hasPermission("system:admin") === true
  const access = await c.var.requireEmployedActor(isAdmin ? "system:admin" : permission)
  const human = await new AuthorizeHumanOperation(c).execute({
    accountId: access.accountId,
    tokenVersion: authentication.tokenVersion,
    sessionFamilyId: authentication.sessionFamilyId,
    permissions: [permission],
    now: access.now,
  })
  if (human instanceof Error) {
    throw new UnavailableError("authorization_unavailable", undefined, { cause: human })
  }
  if (human === "forbidden") {
    throw new ForbiddenError("human_session_required")
  }
  const session: ReviewSession = {
    actor: {
      accountId: access.accountId,
      employeeId: access.employeeId,
      permissions: isAdmin ? new Set(REVIEW_PERMISSION_KEYS) : access.permissionKeys,
    },
    now: () => access.now,
  }
  return {
    session,
    context: withRevisionAccess(c, {
      ...access,
      guards: [...access.guards, ...human.assertions],
    }),
  }
}
