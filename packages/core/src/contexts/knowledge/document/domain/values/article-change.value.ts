import { z } from "zod"
import { articleRules } from "@open-base/core/knowledge/document/lib/article-rules"

type Props = Readonly<{
  id: string
  expected_revision: number
  action: "draft" | "publish" | "verify" | "dispute" | "withdraw"
  content?:
    | {
        kind:
          | "document"
          | "rule"
          | "minutes"
          | "report"
          | "procedure"
          | "decision"
          | "issue"
          | "proposal"
          | "summary"
        name: string
        body: string
        origin: "observation" | "authored" | "statement" | "inference"
        attribution: string
        subject: string
        effective_from: string
        effective_until: string | null
        readers: string[]
        sources: {
          id: string
          revision: number
          locator: string
          relation: "supports" | "disputes" | "answers" | "replaces"
        }[]
      }
    | undefined
  reason?: string | undefined
}>

const text = z.string().trim().min(1).max(200)

const contentSchema = z
  .strictObject({
    kind: z.enum([
      "document",
      "minutes",
      "procedure",
      "rule",
      "decision",
      "report",
      "issue",
      "proposal",
      "summary",
    ]),
    name: text,
    body: z.string().trim().min(1).max(12000),
    origin: z.enum(["authored", "observation", "statement", "inference"]),
    attribution: text,
    subject: text,
    effective_from: z.iso.date(),
    effective_until: z.iso.date().nullable(),
    readers: z.array(z.uuid().lowercase()).max(50),
    sources: z
      .array(
        z.strictObject({
          id: z.uuid().lowercase(),
          revision: z.number().int().positive(),
          locator: text,
          relation: z.enum(["supports", "disputes", "answers", "replaces"]),
        }),
      )
      .max(12),
  })
  .refine(articleRules.isWellFormedContent)

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    action: z.enum(["draft", "publish", "verify", "dispute", "withdraw"]),
    content: contentSchema.optional(),
    /** 理由。省ける。書いたときは版に残す。決定の記録（`decision`）は省けない。 */
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .refine(articleRules.isWellFormedChange)

export class ArticleChangeValue {
  readonly id
  readonly expected_revision
  readonly action
  declare readonly content?: Props["content"]
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.action = value.action

    if (value.content !== undefined) {
      this.content = value.content
    }

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }
}
