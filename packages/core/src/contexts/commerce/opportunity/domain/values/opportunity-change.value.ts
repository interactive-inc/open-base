import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  customer_id: string | null
  stage: "cancelled" | "lead" | "qualified" | "negotiating" | "lost"
  expected_close_on: string | null
  amount_yen: number | null
  loss_reason?: string | undefined
  reason?: string | undefined
}>
export type OpportunityCommand = Props

export class OpportunityChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly customer_id
  readonly stage
  readonly expected_close_on
  readonly amount_yen
  readonly loss_reason
  readonly reason

  constructor(props: Props) {
    const value = OpportunityChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.customer_id = value.customer_id
    this.stage = value.stage
    this.expected_close_on = value.expected_close_on
    this.amount_yen = value.amount_yen
    this.loss_reason = value.loss_reason
    this.reason = value.reason
    Object.freeze(this)
  }

  static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      name: z.string().trim().min(1).max(200),
      customer_id: z.uuid().nullable(),
      stage: z.enum(["lead", "qualified", "negotiating", "lost", "cancelled"]),
      expected_close_on: z.iso.date().nullable(),
      /** 見込みの金額。円の整数。未定なら null。営業目標の見込みは、この額に段階ごとの確度を掛けて数える。 */
      amount_yen: z
        .number()
        .int()
        .nonnegative()
        .max(Number.MAX_SAFE_INTEGER)
        .nullable()
        .default(null),
      loss_reason: z.string().trim().min(1).max(1000).optional(),
      /** 理由。省ける。書いたときは版に残す。 */
      reason: z.string().trim().min(1).max(3000).optional(),
    })
    .refine(
      (item) => (item.stage === "lost") === (item.loss_reason !== undefined),
      "provide a loss reason only when lost",
    )
    .refine(
      (item) => item.customer_id !== null || !["qualified", "negotiating"].includes(item.stage),
      "a qualified opportunity requires a customer",
    )
}
