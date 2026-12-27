import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  type?: "bug" | "request" | "question"
  status?: "open" | "closed"
  label_ids?: ReadonlyArray<string>
}>

const id = z.uuid().lowercase()

const schema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(1).max(2147483646),
    type: z.enum(["bug", "request", "question"]).optional(),
    status: z.enum(["open", "closed"]).optional(),
    label_ids: z
      .array(id)
      .max(20)
      .refine((ids) => new Set(ids).size === ids.length, "duplicate label")
      .optional(),
  })
  .refine(
    (change) =>
      change.type !== undefined || change.status !== undefined || change.label_ids !== undefined,
    "nothing to change",
  )

/** 管理する人が報告に加える変更。省いた項目は前の版のものを引き継ぎ、ラベルは渡した一覧に全て置き換える。 */
export class FeedbackChangeValue {
  readonly id
  readonly expected_revision
  readonly type
  readonly status
  readonly label_ids: ReadonlyArray<string> | undefined

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.type = value.type
    this.status = value.status
    this.label_ids = value.label_ids
    Object.freeze(this)
  }
}
