import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  action: "close" | "cancel" | "draft" | "open"
  questions: string[]
  participants: string[]
  deadline: string
  reason?: string | undefined
}>

export class SurveyChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly action
  readonly questions
  readonly participants
  readonly deadline
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = SurveyChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.action = value.action
    this.questions = value.questions
    this.participants = value.participants
    this.deadline = value.deadline

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }

  private static readonly label = z.string().trim().min(1).max(200)

  static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().nonnegative().max(2147483646),
      /** 理由。省ける。書いたときは版に残す。 */
      reason: z.string().trim().min(1).max(500).optional(),
      name: SurveyChangeValue.label,
      action: z.enum(["draft", "open", "close", "cancel"]),
      questions: z.array(SurveyChangeValue.label).min(1).max(20),
      participants: z.array(z.uuid().lowercase()).min(1).max(90),
      deadline: z.iso.datetime({ precision: 3 }),
    })
    .refine(
      (c) =>
        new Set(c.questions).size === c.questions.length &&
        new Set(c.participants).size === c.participants.length,
    )
}
