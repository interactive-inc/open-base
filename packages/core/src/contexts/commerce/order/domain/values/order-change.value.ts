import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: 0 | 1
  quotation_id: string
  quotation_revision: number
  /** 見積の承認の申請番号。承認を省いて受注するなら null。 */
  application_number: number | null
  contract?: Readonly<{ id: string; revision: number }> | null | undefined
  confirmation_reference: string
  status: "cancelled" | "confirmed"
  reason: string
}>

const schema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.union([z.literal(0), z.literal(1)]),
  quotation_id: z.uuid(),
  quotation_revision: z.number().int().min(2).max(2147483647),
  application_number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable(),
  contract: z
    .strictObject({
      id: z.uuid().lowercase(),
      revision: z.number().int().positive().max(2147483647),
    })
    .nullable()
    .optional(),
  confirmation_reference: z.string().trim().min(1).max(300),
  status: z.enum(["confirmed", "cancelled"]),
  reason: z.string().trim().min(1).max(1000),
})

/** 受注を確定するか取り消す、一つの依頼。 */
export class OrderChangeValue {
  readonly id
  readonly expectedRevision
  readonly quotationId
  readonly quotationRevision
  readonly applicationNumber
  readonly contract
  readonly confirmationReference
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expectedRevision = value.expected_revision
    this.quotationId = value.quotation_id
    this.quotationRevision = value.quotation_revision
    this.applicationNumber = value.application_number
    this.contract = value.contract ?? null
    this.confirmationReference = value.confirmation_reference
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }
}
