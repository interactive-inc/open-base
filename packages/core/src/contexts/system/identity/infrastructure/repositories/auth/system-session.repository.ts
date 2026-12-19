import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { openAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/domain/definitions/audit-event.definition"
import type { RefreshTokenRotationDecision } from "@open-base/core/system/identity/domain/definitions/auth/refresh-token-rotation-decision.definition"
import type { SessionFamilyId } from "@open-base/core/system/identity/domain/schemas/auth/session-family-id.schema"
import type { SessionRotationValue } from "@open-base/core/system/identity/domain/values/auth/session-rotation.value"
import type { SessionRotationAuditEvents } from "@open-base/core/system/identity/domain/definitions/auth/session-rotation-audit-events.definition"
import type { SessionTokenHash } from "@open-base/core/system/identity/domain/schemas/auth/session-token-hash.schema"
import type { SessionEntity } from "@open-base/core/system/identity/domain/entities/session.entity"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { SessionId } from "@open-base/core/system/identity/domain/schemas/auth/session-id.schema"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import { parseSystemSessionRotationResult } from "@open-base/core/system/identity/lib/auth/parse-system-session-rotation-result"
import { PrepareSystemSessionCreateInvariantAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/prepare-system-session-create-invariant.adapter"
import { PrepareSystemSessionRotationAuditAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/prepare-system-session-rotation-audit.adapter"
import { PrepareSystemSessionRotationInvariantAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/prepare-system-session-rotation-invariant.adapter"
import { toSystemSession } from "@open-base/core/system/identity/lib/auth/to-system-session"
import { validateSystemSessionRotationAudits } from "@open-base/core/system/identity/lib/auth/validate-system-session-rotation-audits"
import { SystemAccountRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-account.repository"

type Props = Readonly<{
  context: SystemD1Context
}>

export type RevokeSessionFamilyProps = Readonly<{
  familyId: SessionFamilyId
  revokedAt: Date
  audit: SystemAuditEventProps
}>

export type SystemSessionAuthentication =
  | Readonly<{
      kind: "authenticated"
      accountId: AccountId
      tokenVersion: number
      sessionId: SessionId
      expiresAt: Date
    }>
  | Readonly<{ kind: "rejected"; reason: "invalid" }>
type SystemSessionRepositoryContext = Props
type Context = SystemSessionRepositoryContext

/** canonical System tableだけでSessionEntity lifecycleと監査を原子的に永続化する。 */
export class SystemSessionRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async createWithAudit(
    session: SessionEntity,
    audit: SystemAuditEventProps,
  ): Promise<void | Error> {
    if (session.rotatedAt !== null || session.revokedAt !== null) {
      return new Error("new System SessionEntity must be active")
    }

    try {
      const database = this.c.context.env.DB
      const auditStatements = openAuditWriter(this.c.context).prepareAppend(audit)
      const results = await database.batch([
        this.prepareCreate(session),
        new PrepareSystemSessionCreateInvariantAdapter(
          database,
        ).prepareSystemSessionCreateInvariant(session),
        ...auditStatements,
      ])

      return results.length === 4 && results.every((result) => result.success)
        ? undefined
        : new Error("audited System SessionEntity creation did not succeed")
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to create System SessionEntity")
    }
  }

  /**
   * 絶対寿命の起点を持たない行（列の追加前に作られ、backfill後に旧workerが書いた行）は、
   * 同じfamilyで最も早く作られた行の時刻を起点にし、refreshによる延長を許さない。
   */
  async find(tokenHash: SessionTokenHash): Promise<SessionEntity | null | Error> {
    try {
      const storageRow = await toD1Statement(
        this.c.context.env.DB,
        sql`SELECT session.id, session.account_id, session.family_id, session.token_hash,
                session.token_version,
                coalesce(session.authenticated_at, (
                  SELECT min(family.created_at) FROM system_sessions AS family
                  WHERE family.family_id = session.family_id
                )) AS authenticated_at,
                session.created_at, session.expires_at, session.rotated_at, session.revoked_at
         FROM system_sessions AS session
         WHERE session.token_hash = ${tokenHash}
         LIMIT 1`,
      ).first<Record<string, unknown>>()

      return storageRow === null ? null : toSystemSession(storageRow)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to find System SessionEntity")
    }
  }

  async authenticate(
    command: Readonly<{ rawToken: string; now: Date }>,
    materialService: Readonly<{
      hashRawToken: (rawToken: string) => Promise<SessionTokenHash | Error>
    }>,
  ): Promise<SystemSessionAuthentication | Error> {
    if (!Number.isSafeInteger(command.now.getTime())) {
      return new Error("System Session authentication time is invalid")
    }

    const tokenHash = await materialService.hashRawToken(command.rawToken)
    if (tokenHash instanceof Error) return tokenHash
    const session = await this.find(tokenHash)
    if (session instanceof Error) return session
    if (session === null || session.getUseRejection(command.now) !== null) {
      return Object.freeze({ kind: "rejected" as const, reason: "invalid" as const })
    }

    const accountSession = await SystemAccountRepository.resolveSession({
      accountRepository: new SystemAccountRepository({ database: this.c.context.env.DB }),
      accountId: session.accountId,
      sessionTokenVersion: session.tokenVersion,
    })
    if (accountSession instanceof Error) return accountSession
    if (accountSession.kind === "rejected") {
      return Object.freeze({ kind: "rejected" as const, reason: "invalid" as const })
    }

    return Object.freeze({
      kind: "authenticated" as const,
      accountId: accountSession.account.id,
      tokenVersion: accountSession.account.tokenVersion,
      sessionId: session.id,
      expiresAt: session.expiresAt,
    })
  }

  async rotateWithAudit(
    rotation: SessionRotationValue,
    audits: SessionRotationAuditEvents,
  ): Promise<RefreshTokenRotationDecision | Error> {
    const validationError = validateSystemSessionRotationAudits(rotation, audits)

    if (validationError !== null) return validationError

    try {
      const database = this.c.context.env.DB
      const results = await database.batch([
        new PrepareSystemSessionRotationAuditAdapter().prepareSystemSessionRotationAudit({
          database,
          rotation,
          audits,
        }),
        this.prepareConsumePrevious(rotation, audits),
        this.prepareCreateSuccessor(rotation, audits),
        this.prepareRevokeRejectedFamily(rotation, audits),
        new PrepareSystemSessionRotationInvariantAdapter().prepareSystemSessionRotationInvariant({
          database,
          rotation,
          audits,
        }),
      ])

      if (results.length !== 5 || results.some((result) => !result.success)) {
        return new Error("audited System SessionEntity rotation did not succeed")
      }

      return parseSystemSessionRotationResult(results[0], audits)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to rotate System SessionEntity")
    }
  }

  async revokeFamilyWithAudit(props: RevokeSessionFamilyProps): Promise<void | Error> {
    if (!Number.isFinite(props.revokedAt.getTime())) {
      return new Error("System SessionEntity family revocation time is invalid")
    }

    try {
      const database = this.c.context.env.DB
      const auditStatements = openAuditWriter(this.c.context).prepareAppend(props.audit)
      // 監査には要求時刻を残し、失効時刻は先に確定した更新・後継の作成時刻より前へ戻さない。
      const results = await database.batch([
        toD1Statement(
          database,
          sql`UPDATE system_sessions
             SET revoked_at = max(created_at, coalesce(rotated_at, created_at), ${props.revokedAt.getTime()})
             WHERE family_id = ${props.familyId}
               AND revoked_at IS NULL`,
        ),
        ...auditStatements,
        toD1Statement(
          database,
          sql`SELECT CASE WHEN NOT EXISTS (
               SELECT 1 FROM system_sessions WHERE family_id = ${props.familyId} AND revoked_at IS NULL
             ) THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
      ])

      return results.length === 4 && results.every((result) => result.success)
        ? undefined
        : new Error("audited System SessionEntity family revocation did not succeed")
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to revoke System SessionEntity family")
    }
  }

  private prepareCreate(session: SessionEntity): D1PreparedStatement {
    return toD1Statement(
      this.c.context.env.DB,
      sql`INSERT INTO system_sessions
         (id, account_id, family_id, token_hash, token_version,
          created_at, expires_at, rotated_at, revoked_at, authenticated_at)
       SELECT ${session.id}, ${session.accountId}, ${session.familyId}, ${session.tokenHash}, ${session.tokenVersion}, ${session.createdAt.getTime()}, ${session.expiresAt.getTime()}, NULL, NULL, ${session.authenticatedAt.getTime()}
       WHERE EXISTS (
         SELECT 1 FROM system_accounts
         WHERE id = ${session.accountId} AND status = 'active' AND token_version = ${session.tokenVersion}
       )
       RETURNING id`,
    )
  }

  private prepareConsumePrevious(
    rotation: SessionRotationValue,
    audits: SessionRotationAuditEvents,
  ): D1PreparedStatement {
    const previous = rotation.previous

    return toD1Statement(
      this.c.context.env.DB,
      sql`UPDATE system_sessions
       SET rotated_at = ${previous.rotatedAt?.getTime() ?? Number.NaN}
       WHERE id = ${previous.id} AND token_hash = ${previous.tokenHash} AND account_id = ${previous.accountId} AND family_id = ${previous.familyId}
         AND token_version = ${previous.tokenVersion} AND created_at = ${previous.createdAt.getTime()} AND expires_at = ${previous.expiresAt.getTime()}
         AND rotated_at IS NULL AND revoked_at IS NULL
         AND EXISTS (SELECT 1 FROM system_audit_events WHERE event_id = ${audits.rotated.eventId})`,
    )
  }

  private prepareCreateSuccessor(
    rotation: SessionRotationValue,
    audits: SessionRotationAuditEvents,
  ): D1PreparedStatement {
    const previous = rotation.previous
    const successor = rotation.successor

    return toD1Statement(
      this.c.context.env.DB,
      sql`INSERT INTO system_sessions
         (id, account_id, family_id, token_hash, token_version,
          created_at, expires_at, rotated_at, revoked_at, authenticated_at)
       SELECT ${successor.id}, ${successor.accountId}, ${successor.familyId}, ${successor.tokenHash}, ${successor.tokenVersion}, ${successor.createdAt.getTime()}, ${successor.expiresAt.getTime()}, NULL, NULL, ${successor.authenticatedAt.getTime()}
       WHERE EXISTS (SELECT 1 FROM system_audit_events WHERE event_id = ${audits.rotated.eventId})
         AND EXISTS (
           SELECT 1 FROM system_sessions
           WHERE id = ${previous.id} AND token_hash = ${previous.tokenHash} AND rotated_at = ${successor.createdAt.getTime()} AND revoked_at IS NULL
         )`,
    )
  }

  private prepareRevokeRejectedFamily(
    rotation: SessionRotationValue,
    audits: SessionRotationAuditEvents,
  ): D1PreparedStatement {
    const previous = rotation.previous

    return toD1Statement(
      this.c.context.env.DB,
      sql`UPDATE system_sessions
       SET revoked_at = max(created_at, coalesce(rotated_at, created_at), ${previous.rotatedAt?.getTime() ?? Number.NaN})
       WHERE family_id = ${previous.familyId} AND revoked_at IS NULL
         AND EXISTS (
           SELECT 1 FROM system_audit_events WHERE event_id IN (${audits.reused.eventId}, ${audits.invalid.eventId})
         )`,
    )
  }
}
