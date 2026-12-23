import { z } from "zod"

const schema = z.strictObject({
  id: z.uuid().lowercase(),
  expectedRevision: z.number().int().min(0).max(2147483646),
  opportunityId: z.uuid(),
  name: z.string().trim().min(1).max(200),
  channel: z.enum(["call", "meeting", "visit", "email", "other"]),
  occurredAt: z.iso.datetime({ offset: true }),
  notes: z.string().trim().min(1).max(3000),
  status: z.enum(["recorded", "void"]),
  reason: z.string().trim().min(1).max(3000).optional(),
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
