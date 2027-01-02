import { sameJson } from "@open-base/core/lib/utils"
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

const schema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.union([z.literal(0), z.literal(1)]),
  recipient_id: z.string().regex(/^\S{1,128}$/),
  points: z.number().int().min(1).max(100),
  message: z.string().trim().min(1).max(1000),
  status: z.enum(["given", "cancelled"]),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(500).optional(),
})

export class RecognitionChangeValue {
  readonly id
  readonly expected_revision
  readonly recipient_id
  readonly points
  readonly message
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.recipient_id = value.recipient_id
    this.points = value.points
    this.message = value.message
    this.status = value.status
    this.reason = value.reason

    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: RecognitionChangeValue) {
    return sameJson(this, other)
  }
}
