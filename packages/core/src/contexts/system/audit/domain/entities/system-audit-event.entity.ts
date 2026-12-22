import { InvalidSystemAuditEventError } from "@open-base/core/system/audit/domain/errors"
import type {
  SystemAuditIdentifier,
  SystemAuditOutcome,
  SystemAuditEventInput,
  SystemAuditEventProps,
} from "@open-base/core/system/audit/lib/events/audit-event"

type Props<ActorAccountId extends SystemAuditIdentifier> = Readonly<{
  eventId: string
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
  occurredAtEpochMilliseconds: number
}>

const vocabularyPattern = /^[a-z][a-z0-9_-]*(?:[.:][a-z][a-z0-9_-]*)*$/u

function isJson(value: string | null): boolean {
  if (value === null) {
    return true
  }
  if (typeof value !== "string") {
    return false
  }
  try {
    JSON.parse(value)
    return true
  } catch {
    return false
  }
}

function isCanonical<ActorAccountId extends SystemAuditIdentifier>(
  props: SystemAuditEventProps<ActorAccountId>,
): boolean {
  return (
    typeof props.eventId === "string" &&
    props.eventId.length >= 1 &&
    props.eventId.length <= 256 &&
    (props.actorAccountId === null ||
      (typeof props.actorAccountId === "string" &&
        props.actorAccountId.trim().length >= 1 &&
        props.actorAccountId.length <= 256)) &&
    typeof props.action === "string" &&
    props.action.length <= 200 &&
    vocabularyPattern.test(props.action) &&
    typeof props.targetType === "string" &&
    props.targetType.length <= 100 &&
    vocabularyPattern.test(props.targetType) &&
    (props.targetId === null ||
      (typeof props.targetId === "string" &&
        props.targetId.length >= 1 &&
        props.targetId.length <= 512)) &&
    (props.outcome === "succeeded" || props.outcome === "denied" || props.outcome === "failed") &&
    (props.reasonCode === null ||
      (typeof props.reasonCode === "string" &&
        props.reasonCode.length >= 1 &&
        props.reasonCode.length <= 200)) &&
    isJson(props.authorizationJson) &&
    isJson(props.beforeJson) &&
    isJson(props.afterJson) &&
    isJson(props.metadataJson) &&
    Number.isSafeInteger(props.occurredAtEpochMilliseconds) &&
    Number.isFinite(new Date(props.occurredAtEpochMilliseconds).getTime())
  )
}

/** System上の重要操作を、変更不能なappend-only監査事実として表すEntity。 */
export class SystemAuditEventEntity<
  ActorAccountId extends SystemAuditIdentifier = SystemAuditIdentifier,
> {
  readonly eventId: string
  readonly actorAccountId: ActorAccountId | null
  readonly action: string
  readonly targetType: string
  readonly targetId: string | null
  readonly outcome: SystemAuditOutcome
  readonly reasonCode: string | null
  readonly authorizationJson: string | null
  readonly beforeJson: string | null
  readonly afterJson: string | null
  readonly metadataJson: string | null
  readonly occurredAtEpochMilliseconds: number

  private constructor(props: Props<ActorAccountId>) {
    this.eventId = props.eventId
    this.actorAccountId = props.actorAccountId
    this.action = props.action
    this.targetType = props.targetType
    this.targetId = props.targetId
    this.outcome = props.outcome
    this.reasonCode = props.reasonCode
    this.authorizationJson = props.authorizationJson
    this.beforeJson = props.beforeJson
    this.afterJson = props.afterJson
    this.metadataJson = props.metadataJson
    this.occurredAtEpochMilliseconds = props.occurredAtEpochMilliseconds
    Object.freeze(this)
  }

  snapshot(): SystemAuditEventProps<ActorAccountId> {
    return Object.freeze({
      eventId: this.eventId,
      actorAccountId: this.actorAccountId,
      action: this.action,
      targetType: this.targetType,
      targetId: this.targetId,
      outcome: this.outcome,
      reasonCode: this.reasonCode,
      authorizationJson: this.authorizationJson,
      beforeJson: this.beforeJson,
      afterJson: this.afterJson,
      metadataJson: this.metadataJson,
      occurredAtEpochMilliseconds: this.occurredAtEpochMilliseconds,
    })
  }

  static create<ActorAccountId extends SystemAuditIdentifier>(
    eventId: string,
    input: SystemAuditEventInput<ActorAccountId>,
  ): SystemAuditEventEntity<ActorAccountId> | InvalidSystemAuditEventError {
    let occurredAtEpochMilliseconds: number

    try {
      occurredAtEpochMilliseconds = Date.prototype.getTime.call(input.occurredAt)
    } catch (cause) {
      return new InvalidSystemAuditEventError(cause)
    }

    return SystemAuditEventEntity.restore({
      ...input,
      eventId,
      occurredAtEpochMilliseconds,
    })
  }

  static restore<ActorAccountId extends SystemAuditIdentifier>(
    props: SystemAuditEventProps<ActorAccountId>,
  ): SystemAuditEventEntity<ActorAccountId> | InvalidSystemAuditEventError {
    return isCanonical(props)
      ? new SystemAuditEventEntity(props)
      : new InvalidSystemAuditEventError()
  }
}
