import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { z } from "zod"
import { SystemAuditDisclosurePolicyEntity } from "@open-base/core/system/audit/domain/entities/system-audit-disclosure-policy.entity"
import { SystemAuditDisclosureValue } from "@open-base/core/system/audit/domain/values/audit/system-audit-disclosure.value"
import { SystemAuditDisclosureError } from "@open-base/core/system/audit/domain/errors"
import { permissionKeySchema } from "@open-base/core/lib/validation/permission-key.schema"

export type PreparedSystemAuditDisclosure = Readonly<{
  value: SystemAuditDisclosureValue
  assertions: ReadonlyArray<D1PreparedStatement>
}>

type AuthorizationInput = Readonly<{
  accountId: string
  tokenVersion: number
  at: number
  permission: string
  sessionFamilyId: string | null
}>

/** 読取資格と開示条件の同じsnapshotを一覧・件数・最終監査でも要求する。 */
export class AuthorizeSystemAuditDisclosure {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    input: Readonly<{
      accountId: string
      tokenVersion: number
      sessionFamilyId: string | null
      permission: string
      purpose: string | null
      now: Date
    }>,
  ): Promise<PreparedSystemAuditDisclosure | SystemAuditDisclosureError> {
    if (
      !z.uuid().safeParse(input.accountId).success ||
      !permissionKeySchema.safeParse(input.permission).success ||
      !Number.isSafeInteger(input.tokenVersion) ||
      input.tokenVersion < 0 ||
      !Number.isSafeInteger(input.now.getTime()) ||
      input.now.getTime() < 0
    ) {
      return new SystemAuditDisclosureError("forbidden")
    }

    const access: AuthorizationInput = {
      accountId: input.accountId,
      tokenVersion: input.tokenVersion,
      at: input.now.getTime(),
      permission: input.permission,
      sessionFamilyId: input.sessionFamilyId,
    }

    try {
      const batch = await this.c.env.DB.batch<{
        snapshot?: string
        epoch?: number
        snapshot_json?: string
      }>([
        toD1Statement(this.c.env.DB, AuthorizeSystemAuditDisclosure.authorization(access)),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT count(*) AS epoch FROM system_audit_disclosure_policy_revisions`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT audit.after_json AS snapshot_json FROM system_audit_disclosure_policy_revisions policy
          JOIN system_audit_events audit ON audit.event_id = policy.audit_event_id
          WHERE policy.scope IN ('*', ${input.accountId}) AND policy.revision = (SELECT MAX(revision) FROM system_audit_disclosure_policy_revisions latest WHERE latest.scope = policy.scope)`,
        ),
      ])

      if (batch.length !== 3 || batch.some((result) => !result.success)) {
        return new SystemAuditDisclosureError("unavailable")
      }

      const actor = batch[0]?.results.at(0)?.snapshot

      if (actor === undefined) {
        return new SystemAuditDisclosureError("forbidden")
      }

      const epoch = batch[1]?.results.at(0)?.epoch

      if (typeof epoch !== "number" || !Number.isSafeInteger(epoch) || epoch < 0) {
        return new SystemAuditDisclosureError("unavailable")
      }

      const policies: SystemAuditDisclosurePolicyEntity[] = []

      for (const row of batch[2]?.results ?? []) {
        if (typeof row.snapshot_json !== "string") {
          return new SystemAuditDisclosureError("unavailable")
        }

        const policy = SystemAuditDisclosurePolicyEntity.create(JSON.parse(row.snapshot_json))

        if (policy instanceof Error) {
          return new SystemAuditDisclosureError("unavailable", policy)
        }

        policies.push(policy)
      }

      const value = SystemAuditDisclosureValue.evaluate({
        policies,
        accountId: input.accountId,
        purpose: input.purpose,
        at: input.now,
      })

      if (value instanceof Error) {
        return value
      }

      return Object.freeze({
        value,
        assertions: Object.freeze([
          toD1Statement(
            this.c.env.DB,
            sql`SELECT CASE WHEN EXISTS (SELECT 1 FROM (${AuthorizeSystemAuditDisclosure.authorization(access)}) actor WHERE actor.snapshot = ${actor})
          THEN 1 ELSE json_extract('{}', 'system_audit_read_authorization_changed') END AS ok`,
          ),
          toD1Statement(
            this.c.env.DB,
            sql`SELECT CASE WHEN count(*) = ${epoch} THEN 1
          ELSE json_extract('{}', 'system_audit_disclosure_changed') END AS ok FROM system_audit_disclosure_policy_revisions`,
          ),
        ]),
      })
    } catch (cause) {
      return new SystemAuditDisclosureError("unavailable", cause)
    }
  }

  private static authorization(input: AuthorizationInput): SQL {
    return sql`WITH grants AS (
  SELECT binding.id, binding.role_id, binding.created_at, binding.revoked_at, role.updated_at, permission.permission_key
  FROM system_role_bindings binding JOIN system_iam_roles role ON role.id = binding.role_id
  JOIN system_iam_role_permissions permission ON permission.role_id = role.id
  WHERE binding.account_id = ${input.accountId} AND binding.resource_type IS NULL AND binding.resource_id IS NULL
    AND role.resource_type IS NULL AND role.created_at <= ${input.at} AND binding.created_at <= ${input.at}
    AND (binding.revoked_at IS NULL OR binding.revoked_at > ${input.at})
  ORDER BY binding.id, permission.permission_key
)
SELECT json_object('updatedAt', account.updated_at, 'grants', (SELECT json_group_array(json_object(
  'id', id, 'role', role_id, 'createdAt', created_at, 'revokedAt', revoked_at, 'updatedAt', updated_at, 'permission', permission_key)) FROM grants)) AS snapshot
FROM system_accounts account WHERE account.id = ${input.accountId} AND account.status = 'active' AND account.closed_at IS NULL
  AND account.token_version = ${input.tokenVersion} AND account.created_at <= ${input.at}
  AND (${input.sessionFamilyId} IS NULL OR EXISTS (SELECT 1 FROM system_sessions session
    WHERE session.family_id = ${input.sessionFamilyId} AND session.account_id = account.id AND session.revoked_at IS NULL))
  AND EXISTS (SELECT 1 FROM grants WHERE permission_key IN (${input.permission}, 'system:admin'))`
  }
}
