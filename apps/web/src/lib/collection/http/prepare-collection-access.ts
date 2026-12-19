import { prepareExtensionAccess } from "@/api/http/prepare-extension-access"
import { flushArchive } from "@/lib/collection/flush-archive"
import { hex } from "@open-base/core/app/collection/domain/values/audit-checkpoint.value"
import { AgentGrantRepository } from "@open-base/core/app/collection/infrastructure/repositories/agent-grant.repository"
import { operationPermissions } from "@open-base/core/app/collection/domain/definitions/agent-grant.definition"
import { prepareSystemHumanOperationAuthorization } from "@open-base/core/system/authorization/interface/operations/prepare-system-human-operation-authorization"
import { requestChannel } from "@/lib/http/request-channel"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/restore-workforce-id.definition"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { HTTPException } from "hono/http-exception"
import { prepareSystemReadAuthorization } from "@open-base/core/system/authorization/interface/operations/prepare-system-read-authorization"
import { AuditArchiveAdapter } from "@open-base/core/app/collection/infrastructure/adapters/audit-archive.adapter"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { prepareCompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/operations/prepare-company-authority-snapshot-guard"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"
import type { AppActor } from "@open-base/core/app/collection/domain/definitions/command.definition"
import type { AppChangeEntity } from "@open-base/core/app/collection/domain/entities/app-change.entity"
import {
  collectionAuditQueue,
  collectionAuditReceipts,
} from "@open-base/core/database/schema/app/collection/collections"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

export async function prepareCollectionAccess(
  c: Context<HonoEnv>,
  permission: string,
  target: { action: string; appId?: string; collectionId?: string },
) {
  c.header("Cache-Control", "no-store")
  const authentication = c.var.bearerReadAuthentication
  if (!authentication) throw new HTTPException(401)
  const database = c.env.DB
  const archived = c.env.APP_AUDIT_ARCHIVE !== undefined || c.env.APP_AUDIT_PUBLIC_KEY !== undefined
  if (archived && (!c.env.APP_AUDIT_ARCHIVE || !c.env.APP_AUDIT_PUBLIC_KEY))
    throw new HTTPException(503)
  const now = c.var.now()
  const proof = await prepareSystemReadAuthorization({ database, authentication, at: now })
  if (proof instanceof Error) throw new HTTPException(503)
  if (!proof?.permissionKeys.has(permission)) throw new HTTPException(403)
  const keys = proof.permissionKeys
  const { accountId, machineCredentialId } = authentication
  const machine = machineCredentialId !== null

  const extension = prepareExtensionAccess(c.env, keys, machine, permission, target)
  const channel = requestChannel.getStore() ?? "api"
  const grant =
    machineCredentialId && proof.principalId
      ? await new AgentGrantRepository(database).resolve({
          ...target,
          organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
          credentialId: machineCredentialId,
          principalId: proof.principalId,
          channel,
          now: now.getTime(),
        })
      : null
  if (machine && !grant) throw new HTTPException(403)
  const humanId = grant?.sponsorId ?? accountId
  const companyGuard = await prepareCompanyAuthoritySnapshotGuard(
    { database },
    { accountIds: [humanId], employeeCodes: [] },
  )
  if (companyGuard instanceof Error) throw new HTTPException(503)
  const directory = openCompanyEmployeeDirectory(c)
  const members = await directory.findForAccountIds([humanId])
  if (members instanceof Error) throw new HTTPException(503)
  const employee = members.length === 1 ? members[0]?.employee : null
  if (employee?.employment?.status !== "ACTIVE" || (grant && employee.id !== grant.employeeId))
    throw new HTTPException(403)
  const extra: D1PreparedStatement[] = []
  if (grant) {
    const required = operationPermissions(target.action)
    if (!required.every((key) => keys.has(key))) throw new HTTPException(403)
    const sponsor = await prepareSystemHumanOperationAuthorization({
      database,
      accountId: humanId,
      tokenVersion: grant.tokenVersion,
      sessionFamilyId: null,
      permissions: grant.mode === "delegated" ? required : ["collection:manage"],
      now,
      requireExplicitPermissions: true,
    })
    if (sponsor instanceof Error) throw new HTTPException(503)
    if (sponsor === "forbidden") throw new HTTPException(403)
    extra.push(grant.guard, ...sponsor.assertions)
  }
  const actor: AppActor = Object.freeze({
    accountId,
    channel,
    ...(grant
      ? {
          grant: {
            id: grant.id,
            mode: grant.mode,
            sponsorId: grant.sponsorId,
            expiresAt: grant.expiresAt,
            version: grant.version,
          },
        }
      : {}),
    employeeId: grant?.mode === "autonomous" ? null : employee.id,
    organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
    principalId: proof.principalId,
    credentialId: machineCredentialId,
    canDesign: keys.has("collection:design"),
    canPublish: !machine && keys.has("collection:publish"),
    canWrite: keys.has("collection:write"),
    canManage: grant?.mode !== "delegated" && keys.has("collection:manage"),
  })
  const businessDate = resolveCompanyBusinessDate({
    now: now.toISOString(),
    timeZone: c.env.COMPANY_TIME_ZONE,
  })
  if (businessDate instanceof Error) throw new HTTPException(503)
  const assertions = proof.assertions(c.var.now())
  if (assertions instanceof Error) throw new HTTPException(403)
  const guards = [
    ...assertions,
    companyGuard,
    ...extra,
    ...(extension?.guard ? [extension.guard] : []),
    ...(archived ? [new AuditArchiveAdapter(database).guard(900000)] : []),
  ]
  let intentId: string | undefined
  return {
    database,
    extensionSource: extension?.source,
    actor,
    employeeDate: !machine && keys.has("employee:read") ? businessDate : null,
    now: now.getTime(),
    guards,
    async requireIntent(details: Record<string, unknown>) {
      if (!archived || machine || !target.appId) throw new HTTPException(503)
      const event = createAuditEvent({
        actorAccountId: accountId,
        action: "apps.intent",
        targetType: "app",
        targetId: target.appId,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: JSON.stringify({ permission, actor }),
        beforeJson: null,
        afterJson: null,
        metadataJson: JSON.stringify({
          request_id: c.var.auditContext.requestId,
          operation: target.action,
          ...details,
          command_digest: hex(
            await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(target))),
          ),
        }),
        occurredAt: now,
      })
      if (event instanceof Error) throw new HTTPException(503)
      try {
        await database.batch([...guards, ...new AuditArchiveAdapter(database).prepare(event)])
        await flushArchive(c.env)
        const receipt = await toD1Statement(
          database,
          sql`SELECT sequence FROM ${collectionAuditQueue} JOIN ${collectionAuditReceipts} USING(sequence) WHERE event_id=${event.eventId} AND envelope=${JSON.stringify(event)}`,
        ).first<number>("sequence")
        if (!receipt) throw new Error("Unconfirmed intent")
        guards.push(
          toD1Statement(
            database,
            sql`SELECT CASE WHEN EXISTS (SELECT 1 FROM ${collectionAuditReceipts} r JOIN ${collectionAuditQueue} q USING(sequence) WHERE q.event_id=${event.eventId} AND r.sequence=${receipt}) THEN 1 ELSE json_extract('{}','missing_receipt') END`,
          ),
        )
        intentId = event.eventId
      } catch {
        throw new HTTPException(503)
      }
    },
    permissions: keys,
    tokenVersion: authentication.tokenVersion,
    async canReferenceEmployees(ids: readonly string[]) {
      const others = ids.filter((id) => id !== actor.employeeId)
      if (!others.length) return true
      if (machine || !keys.has("employee:read") || !actor.canManage) return false
      const entries = await directory.findForEmployeeIds(
        others.map((id) => restoreWorkforceId("employee", id)),
      )
      if (entries instanceof Error) throw new HTTPException(503)
      return (
        entries.length === others.length &&
        entries.every((entry) => entry.employment?.status === "ACTIVE")
      )
    },
    auditRead(targetId: string, view: string, metadata: Record<string, unknown>) {
      const event = createAuditEvent({
        actorAccountId: accountId,
        action: "apps." + view,
        targetType: "app",
        targetId,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: JSON.stringify({ permission, actor }),
        beforeJson: null,
        afterJson: null,
        metadataJson: JSON.stringify({
          ...metadata,
          intent_id: intentId,
          request_id: c.var.auditContext.requestId,
        }),
        occurredAt: now,
      })
      if (event instanceof Error) throw new HTTPException(503)
      return new AuditArchiveAdapter(database).prepare(event)
    },
    audit(change: AppChangeEntity) {
      const event = createAuditEvent({
        actorAccountId: accountId,
        action: "apps." + change.command.action,
        targetType: "app",
        targetId: change.definition.id,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: JSON.stringify({ permission, actor }),
        beforeJson: null,
        afterJson: null,
        metadataJson: JSON.stringify({
          sequence: change.sequence,
          intent_id: intentId,
          command_id: change.command.commandId,
          request_id: c.var.auditContext.requestId,
        }),
        occurredAt: now,
      })
      if (event instanceof Error) throw new HTTPException(503)
      return new AuditArchiveAdapter(database).prepare(event)
    },
  }
}
