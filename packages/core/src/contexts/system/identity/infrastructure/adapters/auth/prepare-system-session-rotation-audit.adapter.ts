import { prepareRecordRotationOutcome } from "@/database/statements/system/audit/session-rotation"
import type { SessionRotationAuditEvents } from "@/contexts/system/identity/domain/definitions/auth/session-rotation-audit-events.definition"
import type { SessionRotationValue } from "@/contexts/system/identity/domain/values/auth/session-rotation.value"

type Props = Readonly<{
  database: D1Database
  rotation: SessionRotationValue
  audits: SessionRotationAuditEvents
}>

/** transaction開始時の永続状態からrotation decisionを一度だけ監査行へ固定する。 */
export class PrepareSystemSessionRotationAuditAdapter {
  prepareSystemSessionRotationAudit(props: Props): D1PreparedStatement {
    const previous = props.rotation.previous
    const rotatedAt = previous.rotatedAt?.getTime() ?? Number.NaN
    const rotated = props.audits.rotated
    const reused = props.audits.reused
    const invalid = props.audits.invalid

    return prepareRecordRotationOutcome(props.database).bind(
      previous.id,
      previous.tokenHash,
      previous.accountId,
      previous.familyId,
      previous.tokenVersion,
      previous.createdAt.getTime(),
      previous.expiresAt.getTime(),
      rotatedAt,
      rotated.eventId,
      rotated.actorAccountId,
      rotated.action,
      rotated.targetType,
      rotated.targetId,
      rotated.outcome,
      rotated.reasonCode,
      rotated.authorizationJson,
      rotated.beforeJson,
      rotated.afterJson,
      rotated.metadataJson,
      rotated.occurredAtEpochMilliseconds,
      reused.eventId,
      reused.actorAccountId,
      reused.action,
      reused.targetType,
      reused.targetId,
      reused.outcome,
      reused.reasonCode,
      reused.authorizationJson,
      reused.beforeJson,
      reused.afterJson,
      reused.metadataJson,
      reused.occurredAtEpochMilliseconds,
      invalid.eventId,
      invalid.actorAccountId,
      invalid.action,
      invalid.targetType,
      invalid.targetId,
      invalid.outcome,
      invalid.reasonCode,
      invalid.authorizationJson,
      invalid.beforeJson,
      invalid.afterJson,
      invalid.metadataJson,
      invalid.occurredAtEpochMilliseconds,
    )
  }
}
