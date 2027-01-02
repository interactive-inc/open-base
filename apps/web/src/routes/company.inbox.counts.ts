import { InternalError, UnauthorizedError } from "@/lib/errors"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"

// @authorization authenticated - ログインしていれば誰でも読める。申請は自分が判断できる件数だけを数える
/**
 * GET /inbox/counts — 受信箱ごとの未処理件数を一括取得する。
 * 数えるのは申請だけで、業務別の件数は応答の形を保って0を返す。
 */
export const GET = factory.createHandlers(verifyBearer, async (c) => {
  const session = c.var.session

  if (session === null || c.var.accountTokenVersion === null) {
    throw new UnauthorizedError()
  }

  // --- applications ---
  // 一覧と同じ案件候補者・委任・組織スコープ条件を使い、件数から非公開案件を推測させない。
  const requireActiveAccount = new RequireActiveAccount(c)
  const actorAccountId = await requireActiveAccount.execute({ accountId: session.accountId })
  if (actorAccountId instanceof Error) {
    throw new InternalError("failed to resolve canonical workflow actor", { cause: actorAccountId })
  }
  const applicationInbox = await systemProposalQuery(c).list({
    creatorAccountIds: null,
    actorAccountId,
    statuses: ["pending"],
    procedureKey: null,
    createdFrom: null,
    createdTo: null,
    includeCancelled: false,
    sort: "created_at_desc",
    limit: 1,
    offset: 0,
    at: new Date(c.env.NOW ?? Date.now()),
  })
  if (applicationInbox instanceof Error) {
    throw new InternalError("failed to resolve application inbox scope", {
      cause: applicationInbox,
    })
  }

  return c.json(
    {
      counted: ["applications"],
      applications: applicationInbox.total,
      // 以前の応答を読む利用者向け。個別業務の未処理件数には使わない。
      expenses: 0,
      expenses_has_more: false,
      leaves: 0,
      leaves_has_more: false,
      shifts: 0,
      thanks: 0,
    },
    200,
  )
})
