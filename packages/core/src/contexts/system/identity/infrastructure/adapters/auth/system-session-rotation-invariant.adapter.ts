import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SessionRotationAuditEvents } from "@open-base/core/system/identity/domain/values/auth/session-rotation-audit-events.value"
import type { SessionRotationValue } from "@open-base/core/system/identity/domain/values/auth/session-rotation.value"

type Props = Readonly<{
  rotation: SessionRotationValue
  audits: SessionRotationAuditEvents
}>

/** decision監査とrotation後のSession familyが同じ結果を示すことを検証する。 */
export class SystemSessionRotationInvariantAdapter {
  constructor(private readonly c: Context) {}

  build(props: Props): D1PreparedStatement {
    const previous = props.rotation.previous
    const successor = props.rotation.successor
    const rotatedAt = previous.rotatedAt?.getTime() ?? Number.NaN

    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN
         (SELECT COUNT(*) FROM system_audit_events
          WHERE event_id IN (${props.audits.rotated.eventId}, ${props.audits.reused.eventId}, ${props.audits.invalid.eventId})) = 1
         AND CASE
           WHEN EXISTS (SELECT 1 FROM system_audit_events WHERE event_id = ${props.audits.rotated.eventId}) THEN
             EXISTS (
               SELECT 1 FROM system_sessions
               WHERE id = ${previous.id} AND token_hash = ${previous.tokenHash} AND account_id = ${previous.accountId} AND family_id = ${previous.familyId}
                 AND token_version = ${previous.tokenVersion} AND created_at = ${previous.createdAt.getTime()} AND expires_at = ${previous.expiresAt.getTime()}
                 AND rotated_at = ${rotatedAt} AND revoked_at IS NULL
             )
             AND EXISTS (
               SELECT 1 FROM system_sessions
               WHERE id = ${successor.id} AND token_hash = ${successor.tokenHash} AND account_id = ${successor.accountId} AND family_id = ${successor.familyId}
                 AND token_version = ${successor.tokenVersion} AND created_at = ${successor.createdAt.getTime()} AND expires_at = ${successor.expiresAt.getTime()}
                 AND rotated_at IS NULL AND revoked_at IS NULL
             )
             AND (SELECT COUNT(*) FROM system_sessions
                  WHERE family_id = ${previous.familyId} AND rotated_at IS NULL AND revoked_at IS NULL) = 1
           WHEN EXISTS (SELECT 1 FROM system_audit_events WHERE event_id IN (${props.audits.reused.eventId}, ${props.audits.invalid.eventId})) THEN
             NOT EXISTS (
               SELECT 1 FROM system_sessions WHERE family_id = ${previous.familyId} AND revoked_at IS NULL
             )
           ELSE 0
         END
       THEN 1 ELSE json_extract('', '$') END AS ok`,
    )
  }
}
