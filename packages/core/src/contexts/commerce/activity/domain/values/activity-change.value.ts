import { activityFields } from "@open-base/core/commerce/activity/lib/activity-fields"
import { z } from "zod"

const schema = z.strictObject({
  id: activityFields.id,
  expectedRevision: activityFields.expected_revision,
  opportunityId: activityFields.opportunity_id,
  name: activityFields.name,
  channel: activityFields.channel,
  occurredAt: activityFields.occurred_at,
  notes: activityFields.notes,
  status: activityFields.status,
  reason: activityFields.reason,
})

type Props = Readonly<{
  id: string
  expectedRevision: number
  opportunityId: string
  name: string
  channel: "other" | "call" | "meeting" | "visit" | "email"
  occurredAt: string
  notes: string
  status: "void" | "recorded"
  reason?: string | undefined
}>

export class ActivityChangeValue {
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
    const change = schema.parse(props)

    this.id = change.id
    this.expectedRevision = change.expectedRevision
    this.opportunityId = change.opportunityId
    this.name = change.name
    this.channel = change.channel
    this.occurredAt = change.occurredAt
    this.notes = change.notes
    this.status = change.status
    this.reason = change.reason
    Object.freeze(this)
  }
}
