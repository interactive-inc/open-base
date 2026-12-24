import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"

/**
 * 権限を求めない在籍の従業員の主体。窓口の案内を読むときと、指定された本人が自分を指す指定を受諾するときに使う。
 * 在籍と人の本人のセッションを確かめ、受諾の版はSystemの監査に残す。受諾できるのが指定された本人だけであることは
 * 指定の版が確かめる。
 */
export async function requireActiveWhistleblowingEmployee(c: Context<HonoEnv>) {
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
  return {
    db: database,
    guards: [...assertions, companyGuard],
    accountId: session.accountId,
    employeeId: session.employeeId,
    requestId,
    now,
    disclose: async () => {},
    audit: ((change) => {
      const event = SystemAuditEventValue.create(c.var.uuid(), {
        actorAccountId: session.accountId,
        action: change.action,
        targetType: change.targetType,
        targetId: change.targetId,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: JSON.stringify({ basis: "designee_acknowledgment" }),
        beforeJson: null,
        afterJson: null,
        metadataJson: JSON.stringify({ revision: change.revision, request_id: requestId }),
        occurredAt: now,
      })
      if (event instanceof Error) {
        throw new HTTPException(503, { message: "audit_unavailable" })
      }
      const audit = new SystemAuditWriter(c)
      return audit.prepareAppend(event)
    }) satisfies RevisionAccess["audit"],
  }
}
