import { z } from "zod"

type Props = Readonly<{ id: string; expected_revision: number; name: string }>

const schema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  name: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[^\r\n]*$/),
})

/** ラベルの一つの版。作るときと名前を変えるときに足す。 */
export class FeedbackLabelChangeValue {
  readonly id
  readonly expected_revision
  readonly name

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    Object.freeze(this)
  }
}
