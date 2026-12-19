import { AgentGrantEntity } from "@open-base/core/app/collection/domain/entities/agent-grant.entity"
import { grantOperations } from "@open-base/core/app/collection/domain/definitions/agent-grant.definition"
import { zAccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import {
  collectionAgentGrants,
  collectionAgentRevocations,
  collectionFields,
  collectionPublications,
} from "@open-base/core/database/schema/app/collection/collections"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

type LiveGrant = Readonly<{
  organizationId: string
  credentialId: string
  principalId: string
  channel: string
  now: number
}>
function liveGrant({ organizationId, credentialId, principalId, channel, now }: LiveGrant) {
  return sql`SELECT g.* FROM ${collectionAgentGrants} g
 JOIN ${collectionPublications} p ON p.organization_id=g.organization_id AND p.app_id=g.app_id AND p.version=g.version
 WHERE g.organization_id=${organizationId} AND g.credential_id=${credentialId} AND g.principal_id=${principalId} AND g.channel=${channel}
 AND g.issued_at<=${now} AND g.expires_at>max(${now},CAST((julianday('now')-2440587.5)*86400000 AS INTEGER))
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
  constructor(private readonly database: D1Database) {}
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
    const row = await toD1Statement(this.database, live).first<Stored>()
    if (
      !row ||
      row.app_id !== input.appId ||
      row.collection_id !== (input.collectionId ?? null) ||
      !grantOperations.parse(JSON.parse(row.operations)).some((op) => op === input.action)
    )
      return null
    return {
      id: row.id,
      mode: row.mode,
      employeeId: row.employee_id,
      sponsorId: zAccountId.parse(row.sponsor_id),
      tokenVersion: row.token_version,
      expiresAt: row.expires_at,
      version: row.version,
      guard: toD1Statement(
        this.database,
        sql`SELECT CASE WHEN EXISTS (SELECT 1 FROM (${live}) WHERE id=${row.id}) THEN 1 ELSE json_extract('{}','app_grant_changed') END`,
      ),
    }
  }
  async save(
    grant: AgentGrantEntity,
    guards: readonly D1PreparedStatement[],
    audit: readonly D1PreparedStatement[],
  ) {
    if (!(grant instanceof AgentGrantEntity) || !audit.length) return false
    const { command, actor, now, tokenVersion } = grant
    const db = this.database
    const canManage = Number(actor.canManage)
    // 付与先は有効な別人の agent と機械資格に限り、最新の公開版と存在する collection だけを対象にする。
    const statement =
      command.action === "grant"
        ? toD1Statement(
            db,
            sql`INSERT INTO ${collectionAgentGrants}
 SELECT ${command.grantId},${actor.organizationId},${command.appId},${command.version},${command.collectionId ?? null},${command.principalId},${command.credentialId},${actor.accountId},${actor.employeeId},${tokenVersion},${command.mode},${JSON.stringify(command.operations)},${command.channel},${command.reason},${now},${command.expiresAt} WHERE EXISTS(
 SELECT 1 FROM system_principals p JOIN system_machine_credentials c ON c.principal_id=p.id
 JOIN system_accounts a ON a.id=p.account_id
 WHERE p.kind='agent' AND p.id=${command.principalId} AND c.id=${command.credentialId} AND p.account_id<>${actor.accountId} AND a.status='active' AND a.closed_at IS NULL
 AND c.status='active' AND c.revoked_at IS NULL AND (c.expires_at IS NULL OR c.expires_at>=${command.expiresAt}))
 AND ${command.version}=(SELECT max(version) FROM ${collectionPublications} WHERE organization_id=${actor.organizationId} AND app_id=${command.appId})
 AND (${command.collectionId ?? null} IS NULL OR EXISTS(SELECT 1 FROM ${collectionFields} WHERE organization_id=${actor.organizationId} AND app_id=${command.appId} AND version=${command.version} AND collection_id=${command.collectionId ?? null}))
 ON CONFLICT(id) DO NOTHING`,
          )
        : toD1Statement(
            db,
            sql`INSERT INTO ${collectionAgentRevocations} SELECT id,${actor.accountId},${command.reason},${now} FROM ${collectionAgentGrants} WHERE id=${command.grantId} AND organization_id=${actor.organizationId} AND app_id=${command.appId} AND (sponsor_id=${actor.accountId} OR ${canManage}=1) ON CONFLICT(grant_id) DO NOTHING`,
          )
    try {
      await db.batch([
        ...guards,
        statement,
        command.action === "grant"
          ? toD1Statement(
              db,
              sql`SELECT CASE WHEN EXISTS (
 SELECT 1 FROM (${liveGrant({ organizationId: actor.organizationId, credentialId: command.credentialId, principalId: command.principalId, channel: command.channel, now })}) g JOIN system_machine_credentials c ON c.id=g.credential_id
 JOIN system_principals p ON p.id=c.principal_id JOIN system_accounts a ON a.id=p.account_id
 WHERE g.id=${command.grantId} AND g.app_id=${command.appId} AND g.version=${command.version} AND g.collection_id IS ${command.collectionId ?? null}
 AND g.sponsor_id=${actor.accountId} AND g.employee_id=${actor.employeeId} AND g.token_version=${tokenVersion}
 AND g.mode=${command.mode} AND g.operations=${JSON.stringify(command.operations)} AND g.reason=${command.reason} AND g.expires_at=${command.expiresAt}
 AND p.id=g.principal_id AND p.kind='agent' AND p.account_id<>g.sponsor_id
 AND a.status='active' AND a.closed_at IS NULL AND c.status='active' AND c.revoked_at IS NULL
 AND (c.expires_at IS NULL OR c.expires_at>=g.expires_at)
 ) THEN 1 ELSE json_extract('{}','app_grant_denied') END`,
            )
          : toD1Statement(
              db,
              sql`SELECT CASE WHEN EXISTS (
 SELECT 1 FROM ${collectionAgentRevocations} r JOIN ${collectionAgentGrants} g ON g.id=r.grant_id
 WHERE g.id=${command.grantId} AND g.organization_id=${actor.organizationId} AND g.app_id=${command.appId} AND r.actor_id=${actor.accountId} AND r.reason=${command.reason}
 AND (g.sponsor_id=${actor.accountId} OR ${canManage}=1)
 ) THEN 1 ELSE json_extract('{}','app_grant_denied') END`,
            ),
        ...audit,
      ])
      return true
    } catch (error) {
      if (
        error instanceof Error &&
        /app_grant_denied|UNIQUE constraint failed: collection_agent/.test(error.message)
      )
        return false
      throw error
    }
  }
}
