import {
  BadRequestError,
  ConflictError,
  InternalError,
  NotFoundError,
  UnauthorizedError,
} from "@/lib/errors"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ResolveLiveEmployeeAccess } from "@open-base/core/company/workforce/interface/queries/resolve-live-employee-access"
import { activeDelegations } from "@/api/http/application-requests/active-delegations"
import { resolveCompanyAccountParticipants } from "@/api/http/accounts/resolve-company-account-participants"
import { resolveSystemAccountIdsForEmployees } from "@/api/http/accounts/resolve-system-account-ids-for-employees"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { ReadSystemProcedure } from "@open-base/core/system/workflow/interface/queries/read-system-procedure"
import { factory } from "@/api/http/factory"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const delegationSchema = z.object({
  delegate_employee_code: z.string().min(1).max(64),
  template_code: z.string().min(1).max(64).nullable().default(null),
  starts_at: z.string().datetime({ offset: true }),
  ends_at: z.string().datetime({ offset: true }),
})

// @authorization owner - 本人が委任元または委任先の記録だけを読む
export const GET = factory.createHandlers(verifyBearer, async (c) => {
  const session = c.var.session
  if (session === null) {
    throw new UnauthorizedError()
  }
  const delegations = await activeDelegations(c, session.accountId)
  const rows = await delegations.repository.list(delegations.accountId)
  if (rows instanceof Error) {
    throw new InternalError("failed to list delegations", { cause: rows })
  }
  const participants = await resolveCompanyAccountParticipants(
    c,
    rows.flatMap((row) => [row.delegatorAccountId, row.delegateAccountId]),
  )
  if (participants instanceof Error) {
    throw new InternalError("failed to resolve delegation actors", { cause: participants })
  }
  const byAccount = new Map(participants.map((participant) => [participant.accountId, participant]))

  return c.json(
    {
      data: rows.map((row) => {
        const delegator = byAccount.get(row.delegatorAccountId)
        const delegate = byAccount.get(row.delegateAccountId)
        return {
          id: row.number,
          delegator:
            delegator === undefined
              ? null
              : {
                  id: delegator.employeeId,
                  code: delegator.employeeCode,
                  name: delegator.employeeName,
                },
          delegate:
            delegate === undefined
              ? null
              : {
                  id: delegate.employeeId,
                  code: delegate.employeeCode,
                  name: delegate.employeeName,
                },
          template_code: row.procedureKey,
          starts_at: row.startsAt.toISOString(),
          ends_at: row.endsAt.toISOString(),
          cancelled_at: row.revokedAt?.toISOString() ?? null,
          created_at: row.createdAt.toISOString(),
          can_delete: row.delegatorAccountId === delegations.accountId && row.revokedAt === null,
        }
      }),
    },
    200,
  )
})

// @authorization owner - 本人の判断資格だけを有効なCompany主体へ委任する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", delegationSchema),
  async (c) => {
    const session = c.var.session
    if (session === null) {
      throw new UnauthorizedError()
    }
    const body = c.req.valid("json")
    const startsAt = new Date(body.starts_at)
    const endsAt = new Date(body.ends_at)
    const createdAt = new Date(c.env.NOW ?? Date.now())
    if (endsAt.getTime() <= startsAt.getTime()) {
      throw new BadRequestError("ends_at must be later than starts_at")
    }
    if (startsAt.getTime() < createdAt.getTime()) {
      throw new BadRequestError("starts_at must not be earlier than created_at")
    }
    const delegate = await new CompanyEmployeeDirectory(c).findByCode(body.delegate_employee_code)
    if (delegate instanceof Error) {
      throw new InternalError("internal server error", { cause: delegate })
    }
    if (delegate === null) {
      throw new NotFoundError("active delegate employee not found")
    }
    const employeeAccess = new ResolveLiveEmployeeAccess(c)
    const delegateAccess = await employeeAccess.resolveLiveEmployeeAccess(delegate.id)
    if (delegateAccess instanceof ApplicationError) {
      throw toHttpException(delegateAccess)
    }
    if (delegateAccess === null) {
      throw new NotFoundError("active delegate employee not found")
    }
    if (delegate.id === session.employeeId) {
      throw new BadRequestError("cannot delegate approval to yourself")
    }
    const delegateAccountIds = await resolveSystemAccountIdsForEmployees(c, [delegate.id])
    if (delegateAccountIds instanceof Error || delegateAccountIds.length !== 1) {
      throw new NotFoundError("active delegate employee not found")
    }
    const delegateAccountId = delegateAccountIds[0]
    if (delegateAccountId === undefined) {
      throw new NotFoundError("active delegate employee not found")
    }
    const delegations = await activeDelegations(c, session.accountId)
    let procedureKey = null
    if (body.template_code !== null) {
      const readSystemProcedure = new ReadSystemProcedure(c)
      const procedure = await readSystemProcedure.execute({ key: body.template_code })
      if (procedure instanceof Error) {
        throw new InternalError("failed to load template", { cause: procedure })
      }
      if (procedure === null) {
        throw new NotFoundError("application template not found")
      }
      procedureKey = procedure.key
    }
    const created = await delegations.repository.create({
      delegatorAccountId: delegations.accountId,
      delegateAccountId,
      procedureKey,
      startsAt,
      endsAt,
      createdAt,
    })
    if (created === "overlap") {
      throw new ConflictError("delegation period overlaps")
    }
    if (created instanceof Error) {
      throw new InternalError("failed to create delegation", { cause: created })
    }

    return c.json(
      {
        id: created.number,
        delegate_employee_code: body.delegate_employee_code,
        template_code: created.procedureKey,
        starts_at: created.startsAt.toISOString(),
        ends_at: created.endsAt.toISOString(),
        created_at: created.createdAt.toISOString(),
      },
      201,
    )
  },
)
