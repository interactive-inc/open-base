import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import { SystemAccessTokenAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-access-token.adapter"
import { createContext } from "@open-base/core/lib/database/create-context"

type Props = Readonly<{
  context: SystemD1Context
  jwtSecret: string
  sessionTtlMilliseconds: number
}>

type AuditContext = Readonly<{ authorizationJson: string | null; metadataJson: string | null }>

type IssueProps = Readonly<{
  accountId: AccountIdValue["value"]
  tokenVersion: number
  now: Date
  auditContext: AuditContext
}>

type RevokeProps = Readonly<{ rawToken: string; now: Date }>

export type SystemSessionIssuance =
  | Readonly<{ kind: "issued"; accessToken: string; rawToken: string }>
  | Readonly<{ kind: "rejected"; reason: string }>

/** 保存済みのSession行と、それに結び付くaccess tokenをSQLで用意する。 */
export function createSystemSessionApplications(props: Props) {
  const database = props.context.env.DB

  return Object.freeze({
    issue: {
      async execute(command: IssueProps): Promise<SystemSessionIssuance | Error> {
        const sessionId = crypto.randomUUID()
        const familyId = crypto.randomUUID()
        const rawToken = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll("-", "")
        const at = command.now.getTime()
        const inserted = await database
          .prepare(`INSERT INTO system_sessions
             (id, account_id, family_id, token_hash, token_version, created_at, expires_at, authenticated_at)
             SELECT ?1, id, ?2, ?3, token_version, ?4, ?5, ?4 FROM system_accounts
              WHERE id = ?6 AND status = 'active' AND token_version = ?7`)
          .bind(
            sessionId,
            familyId,
            await toSha256Hex(rawToken),
            at,
            at + props.sessionTtlMilliseconds,
            command.accountId,
            command.tokenVersion,
          )
          .run()
        if (inserted.meta.changes === 0) {
          return { kind: "rejected", reason: "account_unavailable" }
        }
        await database
          .prepare(`INSERT INTO system_audit_events
             (event_id, actor_account_id, action, target_type, target_id, outcome,
              authorization_json, metadata_json, occurred_at)
             VALUES (?1, ?2, 'auth.session.create', 'system:session', ?3, 'succeeded', ?4, ?5, ?6)`)
          .bind(
            crypto.randomUUID(),
            command.accountId,
            sessionId,
            command.auditContext.authorizationJson,
            command.auditContext.metadataJson,
            at,
          )
          .run()
        const accessToken = await new SystemAccessTokenAdapter(createContext(props.context)).issue({
          accountId: command.accountId,
          tokenVersion: command.tokenVersion,
          sessionFamilyId: familyId,
          secret: props.jwtSecret,
          now: command.now,
        })
        return accessToken instanceof Error
          ? accessToken
          : { kind: "issued", accessToken, rawToken }
      },
    },
    revoke: {
      async execute(command: RevokeProps): Promise<void> {
        await database
          .prepare(
            "UPDATE system_sessions SET revoked_at = ?2 WHERE token_hash = ?1 AND revoked_at IS NULL",
          )
          .bind(await toSha256Hex(command.rawToken), command.now.getTime())
          .run()
      },
    },
  })
}
