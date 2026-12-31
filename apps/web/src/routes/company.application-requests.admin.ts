import { parseJsonValue } from "@/api/http/application-requests/parse-json-value"
import { PayloadTooLargeError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationStateValue } from "@open-base/core/company/procedure/domain/values/application-state.value"
import { resolveCompanyAccountParticipants } from "@/api/http/accounts/resolve-company-account-participants"
import { resolveSystemAccountIdsForEmployees } from "@/api/http/accounts/resolve-system-account-ids-for-employees"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { zValidator } from "@hono/zod-validator"
import { ForbiddenError, InternalError, UnauthorizedError } from "@/lib/errors"
import { zAppApplicationAdminList } from "@/api/http/application-requests/application-admin-list-response.schema"
import { toListPage } from "@/lib/to-list-page"
import { z } from "zod"
import { zEmployeeId } from "@/api/http/company/employee-id.schema"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"

const maxPageBytes = 900_000

// @authorization permission - application:read:all保持者だけに限定する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    z.object({
      status: z.enum(["pending", "approved", "rejected"]).optional(),
      applicant_id: zEmployeeId.optional(),
      include: z.literal("payload").optional(),
      template_code: z.string().optional(),
      from: z.string().optional(),
      to: z.string().optional(),
      sort: z.string().optional(),
      limit: z.string().optional(),
      offset: z.string().optional(),
    }),
  ),
  async (c) => {
    const session = c.var.session
    if (session === null) {
      throw new UnauthorizedError()
    }
    if (!session.hasPermission("application:read:all")) {
      throw new ForbiddenError()
    }
    const query = c.req.valid("query")
    const { limit, offset } = toListPage({ limit: query.limit, offset: query.offset })
    let creatorAccountIds = null
    if (query.applicant_id !== undefined) {
      const resolved = await resolveSystemAccountIdsForEmployees(c, [query.applicant_id])
      if (resolved instanceof Error) {
        throw new InternalError("failed to resolve application owner", { cause: resolved })
      }
      creatorAccountIds = resolved
    }
    const createdFrom = new Date(query.from ?? "")
    const createdTo = new Date(query.to ?? "")
    const result = await systemProposalQuery(c).list({
      creatorAccountIds,
      actorAccountId: null,
      statuses:
        query.status === undefined ? null : ApplicationStateValue.systemStatusesOf(query.status),
      procedureKey:
        query.template_code === undefined || query.template_code === ""
          ? null
          : query.template_code,
      // 空値と読めない日時は、期間で絞らない。
      createdFrom: Number.isFinite(createdFrom.getTime()) ? createdFrom : null,
      createdTo: Number.isFinite(createdTo.getTime()) ? createdTo : null,
      includeCancelled: false,
      sort: query.sort === "created_at_asc" ? "created_at_asc" : "created_at_desc",
      limit,
      offset,
      at: new Date(c.env.NOW ?? Date.now()),
    })
    if (result instanceof Error) {
      throw new InternalError("failed to list applications", { cause: result })
    }
    if (query.include) {
      let bytes = 0
      const encoder = new TextEncoder()
      for (const proposal of result.proposals) {
        bytes += encoder.encode(proposal.bodyJson).byteLength
        if (bytes > maxPageBytes) {
          throw toHttpException(
            new PayloadTooLargeError("application_page_too_large", "application_page_too_large"),
          )
        }
      }
    }
    const participants = await resolveCompanyAccountParticipants(
      c,
      result.proposals.map((proposal) => proposal.createdByAccountId),
    )
    if (participants instanceof Error) {
      throw new InternalError("failed to resolve application owners", { cause: participants })
    }
    const participantByAccount = new Map(
      participants.map((participant) => [participant.accountId, participant]),
    )
    const resultPage = zAppApplicationAdminList.parse({
      data: result.proposals.map((proposal) => {
        const participant = participantByAccount.get(proposal.createdByAccountId)
        const state = new ApplicationStateValue({ proposal })
        const payload = query.include ? parseJsonValue(proposal.bodyJson) : null
        if (payload instanceof Error) {
          throw new InternalError("failed to read application payload", { cause: payload })
        }
        return {
          id: proposal.number,
          ...(payload ? { payload: payload.value } : {}),
          template_code: proposal.procedureKey,
          template_name: proposal.title,
          template_category: proposal.category,
          applicant_id: participant?.employeeId ?? null,
          applicant_name: participant?.employeeName ?? "",
          applicant_dept_name: participant?.departmentName ?? null,
          current_step: state.currentStep,
          status: state.status,
          created_at: proposal.createdAt.toISOString(),
        }
      }),
      total: result.total,
    })
    if (query.include) {
      const json = JSON.stringify(resultPage)
      if (new TextEncoder().encode(json).length > maxPageBytes) {
        throw toHttpException(
          new PayloadTooLargeError("application_page_too_large", "application_page_too_large"),
        )
      }
      return c.body(json, 200, { "Content-Type": "application/json; charset=UTF-8" })
    }
    return c.json(resultPage, 200)
  },
)
