import { AgentGrantEntity } from "@/contexts/app/collection/domain/entities/agent-grant.entity"
import { grantOperations } from "@/contexts/app/collection/domain/definitions/agent-grant.definition"
import { zAccountId } from "@/contexts/system/identity/domain/schemas/iam/account-id.schema"

const liveGrant = `SELECT g.* FROM collection_agent_grants g
 JOIN collection_publications p ON p.organization_id=g.organization_id AND p.app_id=g.app_id AND p.version=g.version
 WHERE g.organization_id=?1 AND g.credential_id=?2 AND g.principal_id=?3 AND g.channel=?4
 AND g.issued_at<=?5 AND g.expires_at>max(?5,CAST((julianday('now')-2440587.5)*86400000 AS INTEGER))
 AND NOT EXISTS (SELECT 1 FROM collection_agent_revocations WHERE grant_id=g.id)
 AND NOT EXISTS (SELECT 1 FROM collection_publications newer WHERE newer.organization_id=g.organization_id AND newer.app_id=g.app_id AND newer.version>g.version)`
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
    const parameters = [
      input.organizationId,
      input.credentialId,
      input.principalId,
      input.channel,
      input.now,
    ]
    const row = await this.database
      .prepare(liveGrant)
      .bind(...parameters)
      .first<Stored>()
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
      guard: this.database
        .prepare(
          `SELECT CASE WHEN EXISTS (SELECT 1 FROM (${liveGrant}) WHERE id=?6) THEN 1 ELSE json_extract('{}','app_grant_changed') END`,
        )
        .bind(...parameters, row.id),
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
    const statement =
      command.action === "grant"
        ? db
            .prepare(`INSERT INTO collection_agent_grants
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(
 SELECT 1 FROM system_principals p JOIN system_machine_credentials c ON c.principal_id=p.id
 JOIN system_accounts a ON a.id=p.account_id
 WHERE p.kind='agent' AND p.id=? AND c.id=? AND p.account_id<>? AND a.status='active' AND a.closed_at IS NULL
 AND c.status='active' AND c.revoked_at IS NULL AND (c.expires_at IS NULL OR c.expires_at>=?))
 AND ?=(SELECT max(version) FROM collection_publications WHERE organization_id=? AND app_id=?)
 AND (? IS NULL OR EXISTS(SELECT 1 FROM collection_fields WHERE organization_id=? AND app_id=? AND version=? AND collection_id=?))
 ON CONFLICT(id) DO NOTHING`)
            .bind(
              command.grantId,
              actor.organizationId,
              command.appId,
              command.version,
              command.collectionId ?? null,
              command.principalId,
              command.credentialId,
              actor.accountId,
              actor.employeeId,
              tokenVersion,
              command.mode,
              JSON.stringify(command.operations),
              command.channel,
              command.reason,
              now,
              command.expiresAt,
              command.principalId,
              command.credentialId,
              actor.accountId,
              command.expiresAt,
              command.version,
              actor.organizationId,
              command.appId,
              command.collectionId ?? null,
              actor.organizationId,
              command.appId,
              command.version,
              command.collectionId ?? null,
            )
        : db
            .prepare(
              `INSERT INTO collection_agent_revocations SELECT id,?,?,? FROM collection_agent_grants WHERE id=? AND organization_id=? AND app_id=? AND (sponsor_id=? OR ?=1) ON CONFLICT(grant_id) DO NOTHING`,
            )
            .bind(
              actor.accountId,
              command.reason,
              now,
              command.grantId,
              actor.organizationId,
              command.appId,
              actor.accountId,
              Number(actor.canManage),
            )
    try {
      await db.batch([
        ...guards,
        statement,
        command.action === "grant"
          ? db
              .prepare(`SELECT CASE WHEN EXISTS (
 SELECT 1 FROM (${liveGrant}) g JOIN system_machine_credentials c ON c.id=g.credential_id
 JOIN system_principals p ON p.id=c.principal_id JOIN system_accounts a ON a.id=p.account_id
 WHERE g.id=?6 AND g.app_id=?7 AND g.version=?8 AND g.collection_id IS ?9
 AND g.sponsor_id=?10 AND g.employee_id=?11 AND g.token_version=?12
 AND g.mode=?13 AND g.operations=?14 AND g.reason=?15 AND g.expires_at=?16
 AND p.id=g.principal_id AND p.kind='agent' AND p.account_id<>g.sponsor_id
 AND a.status='active' AND a.closed_at IS NULL AND c.status='active' AND c.revoked_at IS NULL
 AND (c.expires_at IS NULL OR c.expires_at>=g.expires_at)
 ) THEN 1 ELSE json_extract('{}','app_grant_denied') END`)
              .bind(
                actor.organizationId,
                command.credentialId,
                command.principalId,
                command.channel,
                now,
                command.grantId,
                command.appId,
                command.version,
                command.collectionId ?? null,
                actor.accountId,
                actor.employeeId,
                tokenVersion,
                command.mode,
                JSON.stringify(command.operations),
                command.reason,
                command.expiresAt,
              )
          : db
              .prepare(`SELECT CASE WHEN EXISTS (
 SELECT 1 FROM collection_agent_revocations r JOIN collection_agent_grants g ON g.id=r.grant_id
 WHERE g.id=? AND g.organization_id=? AND g.app_id=? AND r.actor_id=? AND r.reason=?
 AND (g.sponsor_id=? OR ?=1)
 ) THEN 1 ELSE json_extract('{}','app_grant_denied') END`)
              .bind(
                command.grantId,
                actor.organizationId,
                command.appId,
                actor.accountId,
                command.reason,
                actor.accountId,
                Number(actor.canManage),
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
