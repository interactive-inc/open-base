import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { accountChanges } from "@open-base/core/database/statements/system/identity/account-changes"
import { openAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type Context = SystemD1Context

/** Account停止・token失効・保護権限保持者とSystem rootの残存・監査を同じbatchへ準備する。 */
export class SystemAccountSuspensionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(input: {
    actorAccountId: AccountId
    targetAccountId: AccountId
    protectedPermissionKeys: ReadonlyArray<string>
    now: Date
  }): ReadonlyArray<D1PreparedStatement> | Error {
    if (!Number.isSafeInteger(input.now.getTime())) return new Error("invalid suspension time")
    const protectedPermissionKeys = [...new Set(input.protectedPermissionKeys)]
    if (protectedPermissionKeys.length === 0 || protectedPermissionKeys.length > 100) {
      return new Error("invalid protected permission keys")
    }
    if (protectedPermissionKeys.some((key) => key.length === 0 || key.length > 200)) {
      return new Error("invalid protected permission keys")
    }
    const afterJson = StableSystemAuditJsonValue.create({ status: "suspended" })
    if (afterJson instanceof Error) return afterJson
    const auditEvent = createAuditEvent({
      actorAccountId: input.actorAccountId,
      action: SYSTEM_AUDIT_ACTIONS.systemAccountSuspended,
      targetType: "system:account",
      targetId: input.targetAccountId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: afterJson?.toString() ?? null,
      metadataJson: null,
      occurredAt: input.now,
    })
    if (auditEvent instanceof Error) return auditEvent
    const database = this.c.env.DB
    const protectedPermissions = JSON.stringify(protectedPermissionKeys)

    return Object.freeze([
      toD1Statement(
        database,
        sql`SELECT CASE WHEN EXISTS (
             SELECT 1
             FROM system_accounts target
             INNER JOIN system_identity_bindings identity ON identity.account_id = target.id
             WHERE target.id = ${input.targetAccountId} AND target.status = 'active'
               AND identity.activated_at IS NOT NULL AND identity.revoked_at IS NULL
               AND (
                 SELECT COUNT(DISTINCT permission.permission_key)
                 FROM system_role_bindings binding
                 INNER JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
                 WHERE binding.account_id = target.id
                   AND binding.resource_type IS NULL AND binding.revoked_at IS NULL
                   AND permission.permission_key IN (SELECT value FROM json_each(${protectedPermissions}))
               ) = ${protectedPermissionKeys.length}
           ) AND NOT EXISTS (
             SELECT 1
             FROM system_accounts account
             INNER JOIN system_identity_bindings identity ON identity.account_id = account.id
             WHERE account.id <> ${input.targetAccountId} AND account.status = 'active'
               AND identity.activated_at IS NOT NULL AND identity.revoked_at IS NULL
               AND (
                 SELECT COUNT(DISTINCT permission.permission_key)
                 FROM system_role_bindings binding
                 INNER JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
                 WHERE binding.account_id = account.id
                   AND binding.resource_type IS NULL AND binding.revoked_at IS NULL
                   AND permission.permission_key IN (SELECT value FROM json_each(${protectedPermissions}))
               ) = ${protectedPermissionKeys.length}
           ) THEN json_extract('', '$') ELSE 1 END AS ok`,
      ),
      toD1Statement(
        database,
        accountChanges.suspendAccount({
          accountId: input.targetAccountId,
          at: input.now.getTime(),
        }),
      ),
      toD1Statement(
        database,
        sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
      toD1Statement(
        database,
        sql`SELECT CASE WHEN EXISTS (
           SELECT 1
           FROM system_accounts account
           INNER JOIN system_identity_bindings identity ON identity.account_id = account.id
           INNER JOIN system_role_bindings binding ON binding.account_id = account.id
           INNER JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
           WHERE account.status = 'active'
             AND identity.activated_at IS NOT NULL AND identity.revoked_at IS NULL
             AND binding.resource_type IS NULL AND binding.revoked_at IS NULL
             AND permission.permission_key = 'system:admin'
         ) THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
      ...openAuditWriter(this.c).prepareAppend(auditEvent),
    ])
  }
}
