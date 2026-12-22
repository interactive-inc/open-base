import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: 0 | 1
  recipient_id: string
  points: number
  message: string
  status: "cancelled" | "given"
  reason?: string | undefined
}>

export class RecognitionChangeValue {
  readonly id
  readonly expected_revision
  readonly recipient_id
  readonly points
  readonly message
  readonly status
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = RecognitionChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.recipient_id = value.recipient_id
    this.points = value.points
    this.message = value.message
    this.status = value.status

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }

  static readonly schema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.union([z.literal(0), z.literal(1)]),
    recipient_id: z.uuid().lowercase(),
    points: z.number().int().min(1).max(100),
    message: z.string().trim().min(1).max(1000),
    status: z.enum(["given", "cancelled"]),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(500).optional(),
  })
}
