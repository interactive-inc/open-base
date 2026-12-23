import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import { resolveCompanyAccountParticipants } from "@/api/http/accounts/resolve-company-account-participants"
import { factory } from "@/api/http/factory"
import { toListPage } from "@/lib/to-list-page"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { InternalError, UnauthorizedError } from "@/lib/errors"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"
import { toApplicationCurrentStep } from "@/api/http/application-requests/to-application-current-step"
import { toApplicationStatus } from "@/api/http/application-requests/to-application-status"
import { z } from "zod"

/** 承認待ち一覧（GET /application-requests/inbox）の 1 件。applicant_name を含む。 */
const zAppApplicationInboxItem = z.object({
  id: z.number(),
  template_name: z.string(),
  applicant_name: z.string(),
  current_step: z.string().nullable(),
  status: z.enum(["pending", "approved", "rejected"]),
  created_at: z.string(),
})

/** 承認待ち一覧（GET /application-requests/inbox）のレスポンス。 */
const zAppApplicationInboxList = z.object({
  data: z.array(zAppApplicationInboxItem),
  total: z.number(),
})

// @authorization service - 固定済みSystem Task候補または有効な代理だけに限定する
export const GET = factory.createHandlers(verifyBearer, async (c) => {
  const session = c.var.session
  if (session === null) {
    throw new UnauthorizedError()
  }
  const { limit, offset } = toListPage({
    limit: c.req.query("limit"),
    offset: c.req.query("offset"),
  })
  const requireActiveAccount = new RequireActiveAccount(c)
  const actorAccountId = await requireActiveAccount.execute({ accountId: session.accountId })
  if (actorAccountId instanceof Error) {
    throw new InternalError("failed to resolve canonical workflow actor", { cause: actorAccountId })
  }
  const sort = c.req.query("sort") === "created_at_asc" ? "created_at_asc" : "created_at_desc"
  const result = await systemProposalQuery(c).list({
    creatorAccountIds: null,
    actorAccountId,
    statuses: ["pending"],
    procedureKey: null,
    createdFrom: null,
    createdTo: null,
    includeCancelled: false,
    sort,
    limit,
    offset,
    at: new Date(c.env.NOW ?? Date.now()),
  })
  if (result instanceof Error) {
    throw new InternalError("failed to list application inbox", { cause: result })
  }
  const participants = await resolveCompanyAccountParticipants(
    c,
    result.proposals.map((proposal) => proposal.createdByAccountId),
  )
  if (participants instanceof Error) {
    throw new InternalError("failed to resolve application owners", { cause: participants })
  }
  const names = new Map(
    participants.map((participant) => [participant.accountId, participant.employeeName]),
  )

  return c.json(
    zAppApplicationInboxList.parse({
      data: result.proposals.map((proposal) => ({
        id: proposal.number,
        template_name: proposal.title,
        applicant_name: names.get(proposal.createdByAccountId) ?? "",
        current_step: toApplicationCurrentStep(proposal),
        status: toApplicationStatus(proposal.status),
        created_at: proposal.createdAt.toISOString(),
      })),
      total: result.total,
    }),
    200,
  )
})
