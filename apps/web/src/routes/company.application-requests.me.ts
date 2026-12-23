import { resolveSystemAccountIdsForEmployees } from "@/api/http/accounts/resolve-system-account-ids-for-employees"
import { factory } from "@/api/http/factory"
import { toListPage } from "@/lib/to-list-page"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { InternalError, UnauthorizedError } from "@/lib/errors"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"
import { parseJsonValue } from "@/api/http/application-requests/parse-json-value"
import { toApplicationCurrentStep } from "@/api/http/application-requests/to-application-current-step"
import { toApplicationStatus } from "@/api/http/application-requests/to-application-status"
import { z } from "zod"

/** 本人の申請一覧（GET /application-requests/me）の 1 件。template_id と payload を含む。 */
const zAppApplicationMineItem = z.object({
  id: z.number().nullable(),
  template_id: z.number(),
  template_name: z.string(),
  status: z.enum(["pending", "approved", "rejected"]),
  current_step: z.string().nullable(),
  payload: z.unknown(),
  created_at: z.string(),
})

/** 本人の申請一覧（GET /application-requests/me）のレスポンス。 */
const zAppApplicationMineList = z.object({
  data: z.array(zAppApplicationMineItem),
  total: z.number(),
})

// @authorization owner - 本人のリソースに限定する
export const GET = factory.createHandlers(verifyBearer, async (c) => {
  const session = c.var.session
  if (session === null) {
    throw new UnauthorizedError()
  }
  const { limit, offset } = toListPage({
    limit: c.req.query("limit"),
    offset: c.req.query("offset"),
  })
  const accountIds = await resolveSystemAccountIdsForEmployees(c, [session.employeeId])
  if (accountIds instanceof Error) {
    throw new InternalError("failed to resolve application owner", { cause: accountIds })
  }
  const result = await systemProposalQuery(c).list({
    creatorAccountIds: accountIds,
    actorAccountId: null,
    statuses: null,
    procedureKey: null,
    createdFrom: null,
    createdTo: null,
    includeCancelled: false,
    sort: "created_at_desc",
    limit,
    offset,
    at: new Date(c.env.NOW ?? Date.now()),
  })
  if (result instanceof Error) {
    throw new InternalError("failed to list applications", { cause: result })
  }
  const data = result.proposals.map((proposal) => {
    const payload = parseJsonValue(proposal.bodyJson)
    if (payload instanceof Error) {
      throw new InternalError("invalid application payload", { cause: payload })
    }
    return {
      id: proposal.number,
      template_id: proposal.procedureNumber,
      template_name: proposal.title,
      status: toApplicationStatus(proposal.status),
      current_step: toApplicationCurrentStep(proposal),
      payload: payload.value,
      created_at: proposal.createdAt.toISOString(),
    }
  })

  return c.json(zAppApplicationMineList.parse({ data, total: result.total }), 200)
})
