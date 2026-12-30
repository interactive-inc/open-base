import { InvalidSystemAuditEventError } from "@open-base/core/system/audit/domain/errors"

type Props<ActorAccountId extends string> = Readonly<{
  eventId: string
  actorAccountId: ActorAccountId | null
  action: string
  targetType: string
  targetId: string | null
  outcome: "succeeded" | "denied" | "failed"
  reasonCode: string | null
  authorizationJson: string | null
  beforeJson: string | null
  afterJson: string | null
  metadataJson: string | null
  occurredAtEpochMilliseconds: number
}>

/** 記録する側が渡す事実。発生日時はDateで受け取る。 */
type Input<ActorAccountId extends string> = Omit<
  Props<ActorAccountId>,
  "eventId" | "occurredAtEpochMilliseconds"
> &
  Readonly<{ occurredAt: Date }>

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

/** System上の重要操作を、変更不能なappend-only監査事実として表す。 */
export class SystemAuditEventValue<ActorAccountId extends string = string> {
  readonly eventId: string
  readonly actorAccountId: ActorAccountId | null
  readonly action: string
  readonly targetType: string
  readonly targetId: string | null
  readonly outcome: Props<ActorAccountId>["outcome"]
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

  /** 既にある監査記録を、別の記録を生成せずに検査する。 */
  static isCanonical<ActorAccountId extends string>(props: Props<ActorAccountId>): boolean {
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

  static create<ActorAccountId extends string>(
    eventId: string,
    input: Input<ActorAccountId>,
  ): SystemAuditEventValue<ActorAccountId> | InvalidSystemAuditEventError {
    let occurredAtEpochMilliseconds: number

    try {
      occurredAtEpochMilliseconds = Date.prototype.getTime.call(input.occurredAt)
    } catch (cause) {
      return new InvalidSystemAuditEventError(cause)
    }

    return SystemAuditEventValue.restore({
      ...input,
      eventId,
      occurredAtEpochMilliseconds,
    })
  }

  static restore<ActorAccountId extends string>(
    props: Props<ActorAccountId>,
  ): SystemAuditEventValue<ActorAccountId> | InvalidSystemAuditEventError {
    return SystemAuditEventValue.isCanonical(props)
      ? new SystemAuditEventValue(props)
      : new InvalidSystemAuditEventError()
  }
}
