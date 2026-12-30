import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import { ForbiddenError } from "@open-base/core/lib/errors"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { PrepareChangeAudit } from "@open-base/core/system/audit/interface/operations/prepare-change-audit"

/**
 * 今日在籍する人の本人のセッションかを、SystemとCompanyで確かめる。`c.var.findActiveEmployee` の標準の実装。権限は
 * 求めないので、本人の指定や申請ごとの資格は呼ぶ側が確かめる。本人と認められなければ `ForbiddenError` を返し、
 * 確かめられなければ503にする。`guards` は、読み書きの時にも変わっていないことを同じバッチで確かめる文。
 */
export async function findActiveEmployee(c: Context<HonoEnv>, basis: string) {
  const session = c.var.session
  const authentication = c.var.bearerReadAuthentication
  const now = c.var.now()
  if (
    !session ||
    !authentication ||
    authentication.machineCredentialId !== null ||
    authentication.accountId !== session.accountId
  ) {
    return new ForbiddenError("human_session_required")
  }
  const authorization = new AuthorizeSystemRead(c)
  const proof = await authorization.execute({ authentication, at: now })
  if (proof instanceof Error) {
    throw new HTTPException(503, { message: "authorization_unavailable" })
  }
  if (proof === null) {
    return new ForbiddenError("permission_required")
  }
  const authoritySnapshot = new CompanyAuthoritySnapshotGuard(c)
  const companyGuard = await authoritySnapshot.execute({
    accountIds: [session.accountId],
    employeeCodes: [],
  })
  const directory = new CompanyEmployeeDirectory(c)
  const people = await directory.findForAccountIds([session.accountId])
  if (companyGuard instanceof Error || people instanceof Error) {
    throw new HTTPException(503, { message: "employment_unavailable" })
  }
  const employee = people.find((person) => person.accountId === session.accountId)?.employee
  if (employee?.id !== session.employeeId || employee.employment?.status !== "ACTIVE") {
    return new ForbiddenError("active_employment_required")
  }
  const assertions = proof.assertions(now)
  if (assertions instanceof Error) {
    throw new HTTPException(403, { message: "authorization_changed" })
  }
  const requestId = c.var.auditContext.requestId
  const changeAudit = new PrepareChangeAudit(c)
  return {
    db: c.env.DB,
    guards: [...assertions, companyGuard],
    accountId: session.accountId,
    employeeId: String(session.employeeId),
    requestId,
    now,
    disclose: async () => {},
    audit: ((change) =>
      changeAudit.execute({
        actorAccountId: session.accountId,
        authorization: { basis },
        change,
        request: { request_id: requestId },
        occurredAt: now,
      })) satisfies RevisionAccess["audit"],
  }
}
