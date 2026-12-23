import { InvalidSystemAuditEventError } from "@open-base/core/system/audit/domain/errors"
import { SystemAuditEventEntity } from "@open-base/core/system/audit/domain/entities/system-audit-event.entity"

/** 永続化方式を露出しない、opaqueなSystem識別子。 */
export type SystemAuditIdentifier = string
export type SystemAuditOutcome = "succeeded" | "denied" | "failed"

export type SystemAuditEventInput<
  ActorAccountId extends SystemAuditIdentifier = SystemAuditIdentifier,
> = Readonly<{
  actorAccountId: ActorAccountId | null
  action: string
  targetType: string
  targetId: string | null
  outcome: SystemAuditOutcome
  reasonCode: string | null
  authorizationJson: string | null
  beforeJson: string | null
  afterJson: string | null
  metadataJson: string | null
  occurredAt: Date
}>

export type SystemAuditEventProps<
  ActorAccountId extends SystemAuditIdentifier = SystemAuditIdentifier,
> = Omit<SystemAuditEventInput<ActorAccountId>, "occurredAt"> &
  Readonly<{
    eventId: string
    occurredAtEpochMilliseconds: number
  }>

/** 検証済みの監査事実だけを呼び出し側へ渡す。 */
export function createAuditEvent<Actor extends SystemAuditIdentifier>(
  eventId: string,
  input: SystemAuditEventInput<Actor>,
): SystemAuditEventProps<Actor> | InvalidSystemAuditEventError {
  const event = SystemAuditEventEntity.create(eventId, input)
  return event instanceof Error ? event : event.snapshot()
}
