import { sql, type SQL } from "drizzle-orm"

type RotationAuditRow = Readonly<{
  eventId: string
  actorAccountId: string | null
  action: string
  targetType: string
  targetId: string | null
  outcome: string
  reasonCode: string | null
  authorizationJson: string | null
  beforeJson: string | null
  afterJson: string | null
  metadataJson: string | null
  occurredAtEpochMilliseconds: number
}>

export type RecordRotationOutcomeInput = Readonly<{
  previous: Readonly<{
    id: string
    tokenHash: string
    accountId: string
    familyId: string
    tokenVersion: number
    createdAt: number
    expiresAt: number
  }>
  rotatedAt: number
  rotated: RotationAuditRow
  reused: RotationAuditRow
  invalid: RotationAuditRow
}>

function auditValues(audit: RotationAuditRow): SQL {
  return sql`${audit.eventId}, ${audit.actorAccountId}, ${audit.action}, ${audit.targetType}, ${audit.targetId}, ${audit.outcome}, ${audit.reasonCode}, ${audit.authorizationJson}, ${audit.beforeJson}, ${audit.afterJson}, ${audit.metadataJson}, ${audit.occurredAtEpochMilliseconds}`
}

/** 同一バッチに組み込む文を準備する。実行と監査は呼び出し元がまとめる。 */
export function recordRotationOutcome(input: RecordRotationOutcomeInput): SQL {
  const previous = input.previous
  return sql`WITH rotation_decision(value) AS (
         SELECT COALESCE((
           SELECT CASE
             WHEN session.rotated_at IS NOT NULL OR session.revoked_at IS NOT NULL THEN 'reused'
             WHEN session.created_at > ${input.rotatedAt} OR session.expires_at <= ${input.rotatedAt} THEN 'invalid'
             WHEN account.id IS NULL
               OR account.status <> 'active'
               OR account.token_version <> session.token_version
             THEN 'invalid'
             WHEN (
               SELECT COUNT(*)
               FROM system_sessions AS active_session
               WHERE active_session.family_id = session.family_id
                 AND active_session.rotated_at IS NULL
                 AND active_session.revoked_at IS NULL
             ) <> 1
             THEN 'invalid'
             ELSE 'rotated'
           END
           FROM system_sessions AS session
           LEFT JOIN system_accounts AS account ON account.id = session.account_id
           WHERE session.id = ${previous.id}
             AND session.token_hash = ${previous.tokenHash}
             AND session.account_id = ${previous.accountId}
             AND session.family_id = ${previous.familyId}
             AND session.token_version = ${previous.tokenVersion}
             AND session.created_at = ${previous.createdAt}
             AND session.expires_at = ${previous.expiresAt}
         ), 'invalid')
       )
       INSERT INTO system_audit_events
         (event_id, actor_account_id, action, target_type, target_id, outcome, reason_code,
          authorization_json, before_json, after_json, metadata_json, occurred_at)
       SELECT ${auditValues(input.rotated)}
       FROM rotation_decision WHERE value = 'rotated'
       UNION ALL
       SELECT ${auditValues(input.reused)}
       FROM rotation_decision WHERE value = 'reused'
       UNION ALL
       SELECT ${auditValues(input.invalid)}
       FROM rotation_decision WHERE value = 'invalid'
       RETURNING event_id`
}
