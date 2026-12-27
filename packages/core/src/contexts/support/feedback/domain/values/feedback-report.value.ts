import { z } from "zod"

type Props = Readonly<{
  id: string
  type: "bug" | "request" | "question"
  title: string
  body: string
  label_ids: ReadonlyArray<string>
}>

const id = z.uuid().lowercase()

const schema = z.strictObject({
  id,
  type: z.enum(["bug", "request", "question"]),
  title: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .regex(/^[^\r\n]*$/),
  body: z.string().trim().min(1).max(10000),
  label_ids: z
    .array(id)
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length, "duplicate label"),
})

/** 使う人が出す報告の内容。題は一行、本文はMarkdownの文字列のまま持つ。 */
export class FeedbackReportValue {
  readonly id
  readonly type
  readonly title
  readonly body
  readonly label_ids: ReadonlyArray<string>

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.type = value.type
    this.title = value.title
    this.body = value.body
    this.label_ids = value.label_ids
    Object.freeze(this)
  }
}
