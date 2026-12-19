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
