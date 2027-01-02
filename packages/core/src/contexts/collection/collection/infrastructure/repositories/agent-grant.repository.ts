import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AgentGrantEntity } from "@open-base/core/collection/collection/domain/entities/agent-grant.entity"
import { AgentOperationsValue } from "@open-base/core/collection/collection/domain/values/agent-operations.value"
import {
  collectionAgentGrants,
  collectionAgentRevocations,
  collectionFields,
  collectionPublications,
} from "@open-base/core/database/schema/collection/collection"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

type LiveGrant = Readonly<{
  organizationId: string
  credentialId: string
  principalId: string
  channel: string
  now: number
}>
function liveGrant(item: LiveGrant) {
  return sql`SELECT g.* FROM ${collectionAgentGrants} g
 JOIN ${collectionPublications} p ON p.organization_id=g.organization_id AND p.app_id=g.app_id AND p.version=g.version
 WHERE g.organization_id=${item.organizationId} AND g.credential_id=${item.credentialId} AND g.principal_id=${item.principalId} AND g.channel=${item.channel}
 AND g.issued_at<=${item.now} AND g.expires_at>max(${item.now},CAST((julianday('now')-2440587.5)*86400000 AS INTEGER))
 AND NOT EXISTS (SELECT 1 FROM ${collectionAgentRevocations} WHERE grant_id=g.id)
 AND NOT EXISTS (SELECT 1 FROM ${collectionPublications} newer WHERE newer.organization_id=g.organization_id AND newer.app_id=g.app_id AND newer.version>g.version)`
}
type Stored = {
  id: string
  sponsor_id: string
  employee_id: string
  app_id: string
  collection_id: string | null
  operations: string
  token_version: number
  mode: string
  version: number
  expires_at: number
}
export class AgentGrantRepository {
  constructor(private readonly c: Context) {}
  async resolve(input: {
    organizationId: string
    principalId: string
    credentialId: string
    channel: string
    now: number
    action: string
    appId?: string
    collectionId?: string
  }) {
    const live = liveGrant(input)
    const row = await toD1Statement(this.c.env.DB, live).first<Stored>()

    if (!row || row.app_id !== input.appId || row.collection_id !== (input.collectionId ?? null)) {
      return null
    }

    const operations = new AgentOperationsValue({ names: JSON.parse(row.operations) })

    if (!operations.includes(input.action)) {
      return null
    }

    return {
      id: row.id,
      mode: row.mode,
      employeeId: row.employee_id,
      sponsorId: new AccountIdValue({ value: row.sponsor_id }).value,
      tokenVersion: row.token_version,
      expiresAt: row.expires_at,
      version: row.version,
      requiredPermissions: operations.requiredPermissionsFor(input.action),
      guard: toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN EXISTS (SELECT 1 FROM (${live}) WHERE id=${row.id}) THEN 1 ELSE json_extract('{}','app_grant_changed') END`,
      ),
    }
  }
  async save(
    grant: AgentGrantEntity,
    guards: readonly D1PreparedStatement[],
    audit: readonly D1PreparedStatement[],
  ) {
    if (!(grant instanceof AgentGrantEntity) || !audit.length) {
      return false
    }

    if (
      grant.action === "grant" &&
      (grant.credentialId === null || grant.principalId === null || grant.channel === null)
    ) {
      throw new Error("grant target missing")
    }

    const db = this.c.env.DB
    const canManage = Number(grant.actor.canManage)

    // 付与先は有効な別人の agent と機械資格に限り、最新の公開版と存在する collection だけを対象にする。
    const statement =
      grant.action === "grant"
        ? toD1Statement(
            db,
            sql`INSERT INTO ${collectionAgentGrants}
 SELECT ${grant.grantId},${grant.actor.organizationId},${grant.appId},${grant.version},${grant.collectionId ?? null},${grant.principalId},${grant.credentialId},${grant.actor.accountId},${grant.actor.employeeId},${grant.tokenVersion},${grant.mode},${JSON.stringify(grant.operations?.names)},${grant.channel},${grant.reason},${grant.now},${grant.expiresAt} WHERE EXISTS(
 SELECT 1 FROM system_principals p JOIN system_machine_credentials c ON c.principal_id=p.id
 JOIN system_accounts a ON a.id=p.account_id
 WHERE p.kind='agent' AND p.id=${grant.principalId} AND c.id=${grant.credentialId} AND p.account_id<>${grant.actor.accountId} AND a.status='active' AND a.closed_at IS NULL
 AND c.status='active' AND c.revoked_at IS NULL AND (c.expires_at IS NULL OR c.expires_at>=${grant.expiresAt}))
 AND ${grant.version}=(SELECT max(version) FROM ${collectionPublications} WHERE organization_id=${grant.actor.organizationId} AND app_id=${grant.appId})
 AND (${grant.collectionId ?? null} IS NULL OR EXISTS(SELECT 1 FROM ${collectionFields} WHERE organization_id=${grant.actor.organizationId} AND app_id=${grant.appId} AND version=${grant.version} AND collection_id=${grant.collectionId ?? null}))
 ON CONFLICT(id) DO NOTHING`,
          )
        : toD1Statement(
            db,
            sql`INSERT INTO ${collectionAgentRevocations} SELECT id,${grant.actor.accountId},${grant.reason},${grant.now} FROM ${collectionAgentGrants} WHERE id=${grant.grantId} AND organization_id=${grant.actor.organizationId} AND app_id=${grant.appId} AND (sponsor_id=${grant.actor.accountId} OR ${canManage}=1) ON CONFLICT(grant_id) DO NOTHING`,
          )

    try {
      await db.batch([
        ...guards,
        statement,
        grant.action === "grant" &&
        grant.credentialId !== null &&
        grant.principalId !== null &&
        grant.channel !== null
          ? toD1Statement(
              db,
              sql`SELECT CASE WHEN EXISTS (
 SELECT 1 FROM (${liveGrant({ organizationId: grant.actor.organizationId, credentialId: grant.credentialId, principalId: grant.principalId, channel: grant.channel, now: grant.now })}) g JOIN system_machine_credentials c ON c.id=g.credential_id
 JOIN system_principals p ON p.id=c.principal_id JOIN system_accounts a ON a.id=p.account_id
 WHERE g.id=${grant.grantId} AND g.app_id=${grant.appId} AND g.version=${grant.version} AND g.collection_id IS ${grant.collectionId ?? null}
 AND g.sponsor_id=${grant.actor.accountId} AND g.employee_id=${grant.actor.employeeId} AND g.token_version=${grant.tokenVersion}
 AND g.mode=${grant.mode} AND g.operations=${JSON.stringify(grant.operations?.names)} AND g.reason=${grant.reason} AND g.expires_at=${grant.expiresAt}
 AND p.id=g.principal_id AND p.kind='agent' AND p.account_id<>g.sponsor_id
 AND a.status='active' AND a.closed_at IS NULL AND c.status='active' AND c.revoked_at IS NULL
 AND (c.expires_at IS NULL OR c.expires_at>=g.expires_at)
 ) THEN 1 ELSE json_extract('{}','app_grant_denied') END`,
            )
          : toD1Statement(
              db,
              sql`SELECT CASE WHEN EXISTS (
 SELECT 1 FROM ${collectionAgentRevocations} r JOIN ${collectionAgentGrants} g ON g.id=r.grant_id
 WHERE g.id=${grant.grantId} AND g.organization_id=${grant.actor.organizationId} AND g.app_id=${grant.appId} AND r.actor_id=${grant.actor.accountId} AND r.reason=${grant.reason}
 AND (g.sponsor_id=${grant.actor.accountId} OR ${canManage}=1)
 ) THEN 1 ELSE json_extract('{}','app_grant_denied') END`,
            ),
        ...audit,
      ])

      return true
    } catch (error) {
      if (
        error instanceof Error &&
        /app_grant_denied|UNIQUE constraint failed: collection_agent/.test(error.message)
      ) {
        return false
      }

      throw error
    }
  }
}
