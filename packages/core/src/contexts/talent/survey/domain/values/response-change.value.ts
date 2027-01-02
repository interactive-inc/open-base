import { hasTwelveDigits, sameJson } from "@open-base/core/lib/utils"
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

const schema = z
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

export class ResponseChangeValue {
  readonly id
  readonly expected_revision
  readonly survey_id
  readonly survey_revision
  readonly action
  readonly answers
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.survey_id = value.survey_id
    this.survey_revision = value.survey_revision
    this.action = value.action
    this.answers = value.answers
    this.reason = value.reason

    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: ResponseChangeValue) {
    return sameJson(this, other)
  }

  /** 保存する自由記述を検査する。過去の版は読み出して訂正・消去できるよう、復元時には適用しない。 */
  static acceptsText(this: void, props: Props) {
    return !hasTwelveDigits(props.reason, ...props.answers)
  }
}
