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

  private constructor(props: Props) {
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

  static restore(props: Props) {
    return new ActivityEntity(props)
  }

  static change(previous: ActivityEntity | null, next: ActivityChangeValue) {
    if (previous === null) {
      if (next.expectedRevision !== 0 || next.status !== "recorded") {
        return null
      }
    } else if (
      previous.id !== next.id ||
      previous.expectedRevision + 1 !== next.expectedRevision ||
      previous.opportunityId !== next.opportunityId ||
      previous.status === "void"
    ) {
      return null
    }

    return new ActivityEntity(next)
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
