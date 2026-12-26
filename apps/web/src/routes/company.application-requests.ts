import { ApplicationStateValue } from "@open-base/core/company/procedure/domain/values/application-state.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { SubmitApplication } from "@open-base/core/company/procedure/application/submit-application"
import { openApplicationWrite } from "@/api/http/application-requests/open-application-write"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"
import { parseJsonValue } from "@/api/http/application-requests/parse-json-value"
import { resolveCompanyAccountParticipants } from "@/api/http/accounts/resolve-company-account-participants"
import { resolveSystemAccountIdsForEmployees } from "@/api/http/accounts/resolve-system-account-ids-for-employees"
import { parseSystemProcedurePolicy } from "@/api/http/application-templates/parse-system-procedure-policy"
import {
  BadRequestError,
  ForbiddenError,
  InternalError,
  UnauthorizedError,
  UnprocessableEntityError,
} from "@/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { factory } from "@/api/http/factory"
import { jsonPayloadSchema } from "@/lib/json-payload-schema"
import { ReadOrganizationUnitEmployeeIds } from "@open-base/core/company/organization/interface/queries/read-organization-unit-employee-ids"
import { toListPage } from "@/lib/to-list-page"
import { zAppApplication } from "@/api/http/application-requests/application-response.schema"
import { zAppApplicationAdminList } from "@/api/http/application-requests/application-admin-list-response.schema"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toApplicationDecisionTarget } from "@/api/http/application-requests/to-application-decision-target"
import { codeSchema } from "@open-base/core/lib/validation/code.schema"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization permission - 権限キーとCompany組織範囲で判定する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    z.object({
      status: z.enum(["pending", "approved", "rejected"]).optional(),
      scope: z.enum(["department"]).optional(),
      department_code: z.string().optional(),
      limit: z.string().optional(),
      offset: z.string().optional(),
    }),
  ),
  async (c) => {
    const session = c.var.session
    if (session === null) {
      throw new UnauthorizedError()
    }
    const query = c.req.valid("query")
    const { limit, offset } = toListPage({ limit: query.limit, offset: query.offset })
    let employeeIds: ReadonlyArray<EmployeeId>
    if (query.scope === "department") {
      const departmentCode = query.department_code ?? null
      if (departmentCode === null) {
        throw new UnprocessableEntityError("department_code is required for scope=department")
      }
      const readOrganizationUnitEmployeeIds = new ReadOrganizationUnitEmployeeIds(c)
      const departmentEmployeeIds = await readOrganizationUnitEmployeeIds.execute({
        organizationUnitCode: departmentCode,
      })
      if (departmentEmployeeIds instanceof Error) {
        throw new InternalError("failed to resolve department employees", {
          cause: departmentEmployeeIds,
        })
      }
      employeeIds = departmentEmployeeIds
      const allowed =
        session.hasPermission("application:read:all") ||
        (session.hasPermission("application:read:department") &&
          employeeIds.includes(session.employeeId))
      if (!allowed) {
        throw new ForbiddenError()
      }
    } else {
      employeeIds = [session.employeeId]
    }
    const accountIds = await resolveSystemAccountIdsForEmployees(c, employeeIds)
    if (accountIds instanceof Error) {
      throw new InternalError("failed to resolve application owners", { cause: accountIds })
    }
    const result = await systemProposalQuery(c).list({
      creatorAccountIds: accountIds,
      actorAccountId: null,
      statuses:
        query.status === undefined ? null : ApplicationStateValue.systemStatusesOf(query.status),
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

    return c.json(
      zAppApplicationAdminList.parse({
        data: result.proposals.map((proposal) => {
          const participant = participantByAccount.get(proposal.createdByAccountId)
          const state = new ApplicationStateValue({ proposal })
          return {
            id: proposal.number,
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
      }),
      200,
    )
  },
)

// @authorization owner - 本人のリソースに限定する
/** POST /application-requests — 本人として申請を作成。Idempotency-Keyは申請の系列になり、送り直しには先の申請を返す */
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator(
    "json",
    z.object({
      template_code: codeSchema,
      payload: jsonPayloadSchema,
    }),
  ),
  async (c) => {
    const body = c.req.valid("json")

    const session = c.var.session

    if (session === null) {
      throw new UnauthorizedError()
    }

    const key = z.uuid().lowercase().optional().safeParse(c.req.header("Idempotency-Key"))

    if (!key.success) {
      throw new BadRequestError("Idempotency-Key must be a UUID")
    }

    const participants = await resolveCompanyAccountParticipants(c, [session.accountId])

    if (participants instanceof Error) {
      throw new InternalError("failed to find applicant", { cause: participants })
    }

    const { company, deps } = await openApplicationWrite(c)
    const submitApplication = new SubmitApplication(company, deps)

    const submitted = await submitApplication.execute({
      procedureKey: body.template_code,
      completionOperationKey: null,
      payload: body.payload,
      applicant: { accountId: session.accountId, employeeId: session.employeeId },
      seriesId: key.data ?? null,
      submittedAt: new Date(c.env.NOW ?? Date.now()),
    })

    if (submitted instanceof ApplicationError) {
      throw toHttpException(submitted)
    }

    const policy = parseSystemProcedurePolicy(submitted.proposal.decisionPolicyJson)
    const payload = parseJsonValue(submitted.proposal.bodyJson)
    if (policy instanceof Error || payload instanceof Error) {
      throw new InternalError("invalid application data")
    }
    const state = new ApplicationStateValue({ proposal: submitted.proposal })
    const responseBody = zAppApplication.parse({
      id: submitted.proposal.number,
      decision_target: toApplicationDecisionTarget(state),
      can_decide: false,
      template_code: submitted.proposal.procedureKey,
      template_name: submitted.proposal.title,
      applicant_name: participants[0]?.employeeName ?? "",
      status: state.status,
      current_step: state.currentStep,
      payload: payload.value,
      created_at: submitted.proposal.createdAt.toISOString(),
      approver_roles: policy.approverRoles,
    })

    return c.json(responseBody, 201)
  },
)
