import { z } from "zod"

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

export class ArticleChangeValue {
  readonly id
  readonly expected_revision
  readonly action
  declare readonly content?: Props["content"]
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = ArticleChangeValue.schema.parse(props)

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

  private static readonly text = z.string().trim().min(1).max(200)

  private static readonly source = z.strictObject({
    id: z.uuid().lowercase(),
    revision: z.number().int().positive(),
    locator: ArticleChangeValue.text,
    relation: z.enum(["supports", "disputes", "answers", "replaces"]),
  })

  static readonly articleContentSchema = z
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
      name: ArticleChangeValue.text,
      body: z.string().trim().min(1).max(12000),
      origin: z.enum(["authored", "observation", "statement", "inference"]),
      attribution: ArticleChangeValue.text,
      subject: ArticleChangeValue.text,
      effective_from: z.iso.date(),
      effective_until: z.iso.date().nullable(),
      readers: z.array(z.uuid().lowercase()).max(50),
      sources: z.array(ArticleChangeValue.source).max(12),
    })
    .refine(
      (c) =>
        (!c.effective_until || c.effective_until > c.effective_from) &&
        new Set(c.readers).size === c.readers.length &&
        new Set(c.sources.map((s) => s.id)).size === c.sources.length &&
        (!["summary", "decision"].includes(c.kind) || c.sources.length > 0) &&
        (c.origin !== "inference" || c.sources.length > 0),
    )

  static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().nonnegative().max(2147483646),
      action: z.enum(["draft", "publish", "verify", "dispute", "withdraw"]),
      content: ArticleChangeValue.articleContentSchema.optional(),
      /** 理由。省ける。書いたときは版に残す。決定の記録（`decision`）は省けない。 */
      reason: z.string().trim().min(1).max(500).optional(),
    })
    .refine(
      (c) =>
        (c.action === "draft") === (c.content !== undefined) &&
        !c.content?.sources.some((s) => s.id === c.id),
    )
}
