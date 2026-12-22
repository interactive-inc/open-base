import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: 0 | 1
  quotation_id: string
  quotation_revision: number
  application_number: number
  confirmation_reference: string
  status: "cancelled" | "confirmed"
  reason: string
}>
export type OrderCommand = Props

export class OrderChangeValue {
  readonly id
  readonly expected_revision
  readonly quotation_id
  readonly quotation_revision
  readonly application_number
  readonly confirmation_reference
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = OrderChangeValue.schema.parse(props)
    this.id = value.id
    this.expected_revision = value.expected_revision
    this.quotation_id = value.quotation_id
    this.quotation_revision = value.quotation_revision
    this.application_number = value.application_number
    this.confirmation_reference = value.confirmation_reference
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  static readonly schema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.union([z.literal(0), z.literal(1)]),
    quotation_id: z.uuid(),
    quotation_revision: z.number().int().min(2).max(2147483647),
    application_number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    confirmation_reference: z.string().trim().min(1).max(300),
    status: z.enum(["confirmed", "cancelled"]),
    reason: z.string().trim().min(1).max(1000),
  })
}
