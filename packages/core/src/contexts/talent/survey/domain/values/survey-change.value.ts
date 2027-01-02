import { hasTwelveDigits, sameJson } from "@open-base/core/lib/utils"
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

const label = z.string().trim().min(1).max(200)

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(500).optional(),
    name: label,
    action: z.enum(["draft", "open", "close", "cancel"]),
    questions: z.array(label).min(1).max(20),
    participants: z
      .array(z.string().regex(/^\S{1,128}$/))
      .min(1)
      .max(90),
    deadline: z.iso.datetime({ precision: 3 }),
  })
  .refine(
    (c) =>
      new Set(c.questions).size === c.questions.length &&
      new Set(c.participants).size === c.participants.length,
  )

export class SurveyChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly action
  readonly questions
  readonly participants
  readonly deadline
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.action = value.action
    this.questions = value.questions
    this.participants = value.participants
    this.deadline = value.deadline
    this.reason = value.reason

    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: SurveyChangeValue) {
    return sameJson(this, other)
  }

  /** この変更で調査がどの状態になるか。 */
  get status() {
    if (this.action === "close") {
      return "closed"
    }

    return this.action === "cancel" ? "cancelled" : this.action
  }

  /** 題名、締切、設問、招待する人のどれも前の版から変えていないか。設問と人は並びも比べる。 */
  hasSameContent(other: SurveyChangeValue) {
    return (
      this.name === other.name &&
      this.deadline === other.deadline &&
      sameJson(this.questions, other.questions) &&
      sameJson(this.participants, other.participants)
    )
  }

  /** 保存する自由記述を検査する。過去の版は読み出して訂正・消去できるよう、復元時には適用しない。 */
  static acceptsText(this: void, props: Props) {
    return !hasTwelveDigits(props.name, props.reason, ...props.questions)
  }
}
