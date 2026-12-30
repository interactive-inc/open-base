import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { PrepareChangeAudit } from "@open-base/core/system/audit/interface/operations/prepare-change-audit"

/** 台帳全体の権限に依らず、本人の指定や申請ごとの資格を別途確かめる操作のため、在籍と本人のセッションを確かめる。 */
export async function requireActiveEmployee(
  c: Context<HonoEnv>,
  basis: "designee_acknowledgment" | "submission_decider",
) {
  c.header("Cache-Control", "no-store")
  const session = c.var.session
  const authentication = c.var.bearerReadAuthentication
  const now = c.var.now()
  const database = c.env.DB
  if (
    !session ||
    !authentication ||
    authentication.machineCredentialId !== null ||
    authentication.accountId !== session.accountId
  ) {
    throw new HTTPException(403, { message: "human_session_required" })
  }
  const authorization = new AuthorizeSystemRead(c)
  const proof = await authorization.execute({
    authentication,
    at: now,
  })
  if (proof instanceof Error) {
    throw new HTTPException(503, { message: "authorization_unavailable" })
  }
  if (proof === null) {
    throw new HTTPException(403, { message: "permission_required" })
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
    throw new HTTPException(403, { message: "active_employment_required" })
  }
  const assertions = proof.assertions(now)
  if (assertions instanceof Error) {
    throw new HTTPException(403, { message: "authorization_changed" })
  }
  const requestId = c.var.auditContext.requestId
  const changeAudit = new PrepareChangeAudit(c)
  return {
    db: database,
    guards: [...assertions, companyGuard],
    accountId: session.accountId,
    employeeId: session.employeeId,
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
