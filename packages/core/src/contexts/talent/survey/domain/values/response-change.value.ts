import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  survey_id: string
  survey_revision: number
  action: "amend" | "withdraw" | "submit"
  answers: string[]
  reason?: string | undefined
}>

export class ResponseChangeValue {
  readonly id
  readonly expected_revision
  readonly survey_id
  readonly survey_revision
  readonly action
  readonly answers
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = ResponseChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.survey_id = value.survey_id
    this.survey_revision = value.survey_revision
    this.action = value.action
    this.answers = value.answers

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }

  static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().nonnegative().max(2147483646),
      /** 理由。省ける。書いたときは版に残す。 */
      reason: z.string().trim().min(1).max(500).optional(),
      survey_id: z.uuid().lowercase(),
      survey_revision: z.number().int().positive(),
      action: z.enum(["submit", "amend", "withdraw"]),
      answers: z.array(z.string().trim().min(1).max(1200)).max(20),
    })
    .refine((c) => (c.action === "withdraw") === (c.answers.length === 0))
}
