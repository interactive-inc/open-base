import { ConflictError } from "@open-base/core/lib/errors"
import type { ActivityChangeValue } from "@open-base/core/commerce/activity/domain/values/activity-change.value"

type Props = Readonly<{
  id: string
  expectedRevision: number
  opportunityId: string
  name: string
  channel: "other" | "call" | "meeting" | "visit" | "email"
  occurredAt: string
  notes: string
  status: "void" | "recorded"
  reason: string | undefined
}>

/** 営業活動の版。 */
export class ActivityEntity {
  readonly id
  readonly expectedRevision
  readonly opportunityId
  readonly name
  readonly channel
  readonly occurredAt
  readonly notes
  readonly status
  readonly reason

  constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.opportunityId = props.opportunityId
    this.name = props.name
    this.channel = props.channel
    this.occurredAt = props.occurredAt
    this.notes = props.notes
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 最初の版。記録した活動だけで始める。 */
  static open(command: ActivityChangeValue) {
    if (command.expectedRevision !== 0 || command.status !== "recorded") {
      return new ConflictError("invalid_activity_transition")
    }

    return new ActivityEntity(command)
  }

  get revision() {
    return this.expectedRevision + 1
  }

  /** 次の版。商談は差し替えず、取り消した活動には版を足さない。 */
  change(command: ActivityChangeValue) {
    if (
      command.id !== this.id ||
      command.expectedRevision !== this.revision ||
      command.opportunityId !== this.opportunityId ||
      this.status === "void"
    ) {
      return new ConflictError("invalid_activity_transition")
    }

    return new ActivityEntity(command)
  }

  /** この版が、その依頼を記録したものか。同じ依頼の再送を見分ける。 */
  isResultOf(change: ActivityChangeValue): boolean {
    return (
      this.id === change.id &&
      this.expectedRevision === change.expectedRevision &&
      this.opportunityId === change.opportunityId &&
      this.name === change.name &&
      this.channel === change.channel &&
      this.occurredAt === change.occurredAt &&
      this.notes === change.notes &&
      this.status === change.status &&
      this.reason === change.reason
    )
  }
}
