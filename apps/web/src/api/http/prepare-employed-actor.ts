import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { HTTPException } from "hono/http-exception"
import { prepareSystemReadAuthorization } from "@open-base/core/system/authorization/interface/operations/prepare-system-read-authorization"
import { prepareCompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/operations/prepare-company-authority-snapshot-guard"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { prepareSystemAuditEventAppend } from "@open-base/core/system/audit/interface/operations/prepare-system-audit-event-append"

export async function prepareEmployedActor(c: Context<HonoEnv>, permission: string) {
  c.header("Cache-Control", "no-store")
  const actor = c.var.session
  const authentication = c.var.bearerReadAuthentication
  const now = c.var.now()
  const database = c.env.DB
  if (
    !actor ||
    !authentication ||
    authentication.machineCredentialId !== null ||
    authentication.accountId !== actor.accountId
  )
    throw new HTTPException(403, { message: "human_session_required" })
  const proof = await prepareSystemReadAuthorization({ database, authentication, at: now })
  if (proof instanceof Error) throw new HTTPException(503, { message: "authorization_unavailable" })
  if (proof === null || !proof.permissionKeys.has(permission))
    throw new HTTPException(403, { message: "permission_required" })
  const companyGuard = await prepareCompanyAuthoritySnapshotGuard(
    { database },
    {
      accountIds: [actor.accountId],
      employeeCodes: [],
    },
  )
  const people = await openCompanyEmployeeDirectory(c).findForAccountIds([actor.accountId])
  if (companyGuard instanceof Error || people instanceof Error)
    throw new HTTPException(503, { message: "employment_unavailable" })
  const employee = people.find((person) => person.accountId === actor.accountId)?.employee
  if (employee?.id !== actor.employeeId || employee.employment?.status !== "ACTIVE")
    throw new HTTPException(403, { message: "active_employment_required" })
  const assertions = proof.assertions(now)
  if (assertions instanceof Error)
    throw new HTTPException(403, { message: "authorization_changed" })
  const requestId = c.var.auditContext.requestId
  return {
    db: database,
    permissionKeys: proof.permissionKeys,
    guards: [...assertions, companyGuard],
    accountId: actor.accountId,
    employeeId: actor.employeeId,
    requestId,
    disclose: async (target: string, records: ReadonlyArray<{ id: string; revision: number }>) => {
      const event = createAuditEvent({
        actorAccountId: actor.accountId,
        action: `${target}.records.read`,
        targetType: target,
        targetId: records.length === 1 ? records[0]!.id : null,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: JSON.stringify({ permission }),
        beforeJson: null,
        afterJson: null,
        metadataJson: JSON.stringify({ records, request_id: requestId }),
        occurredAt: now,
      })
      if (event instanceof Error) throw new HTTPException(503, { message: "audit_unavailable" })
      try {
        await database.batch([
          ...assertions,
          companyGuard,
          ...prepareSystemAuditEventAppend({ database, event }),
        ])
      } catch {
        throw new HTTPException(503, { message: "disclosure_unavailable" })
      }
    },
    audit: (target: string, id: string, revision: number, action = `${target}.record.saved`) => {
      const event = createAuditEvent({
        actorAccountId: actor.accountId,
        action,
        targetType: target,
        targetId: id,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: JSON.stringify({ permission }),
        beforeJson: null,
        afterJson: null,
        metadataJson: JSON.stringify({ revision, request_id: requestId }),
        occurredAt: now,
      })
      if (event instanceof Error) throw new HTTPException(503, { message: "audit_unavailable" })
      return prepareSystemAuditEventAppend({ database, event })
    },
    now,
  }
}
