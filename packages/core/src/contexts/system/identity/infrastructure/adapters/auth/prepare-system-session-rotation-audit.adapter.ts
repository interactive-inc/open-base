import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { recordRotationOutcome } from "@open-base/core/database/statements/system/audit/session-rotation"
import type { SessionRotationAuditEvents } from "@open-base/core/system/identity/domain/definitions/auth/session-rotation-audit-events.definition"
import type { SessionRotationValue } from "@open-base/core/system/identity/domain/values/auth/session-rotation.value"

type Props = Readonly<{
  database: D1Database
  rotation: SessionRotationValue
  audits: SessionRotationAuditEvents
}>

/** transaction開始時の永続状態からrotation decisionを一度だけ監査行へ固定する。 */
export class PrepareSystemSessionRotationAuditAdapter {
  prepareSystemSessionRotationAudit(props: Props): D1PreparedStatement {
    const previous = props.rotation.previous

    return toD1Statement(
      props.database,
      recordRotationOutcome({
        previous: {
          id: previous.id,
          tokenHash: previous.tokenHash,
          accountId: previous.accountId,
          familyId: previous.familyId,
          tokenVersion: previous.tokenVersion,
          createdAt: previous.createdAt.getTime(),
          expiresAt: previous.expiresAt.getTime(),
        },
        rotatedAt: previous.rotatedAt?.getTime() ?? Number.NaN,
        rotated: props.audits.rotated,
        reused: props.audits.reused,
        invalid: props.audits.invalid,
      }),
    )
  }
}
