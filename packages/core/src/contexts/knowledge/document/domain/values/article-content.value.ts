import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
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
}>

/** 資料の内容。本文と有効期間、読める人、出典を持つ。 */
export class ArticleContentValue {
  private static readonly text = z.string().trim().min(1).max(200)

  private static readonly schema = z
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
      name: ArticleContentValue.text,
      body: z.string().trim().min(1).max(12000),
      origin: z.enum(["authored", "observation", "statement", "inference"]),
      attribution: ArticleContentValue.text,
      subject: ArticleContentValue.text,
      effective_from: z.iso.date(),
      effective_until: z.iso.date().nullable(),
      readers: z.array(z.uuid().lowercase()).max(50),
      sources: z
        .array(
          z.strictObject({
            id: z.uuid().lowercase(),
            revision: z.number().int().positive(),
            locator: ArticleContentValue.text,
            relation: z.enum(["supports", "disputes", "answers", "replaces"]),
          }),
        )
        .max(12),
    })
    .refine((value) => ArticleContentValue.isWellFormed(value))

  readonly kind
  readonly name
  readonly body
  readonly origin
  readonly attribution
  readonly subject
  readonly effective_from
  readonly effective_until
  readonly readers
  readonly sources

  constructor(props: Props) {
    const content = ArticleContentValue.schema.parse(props)

    this.kind = content.kind
    this.name = content.name
    this.body = content.body
    this.origin = content.origin
    this.attribution = content.attribution
    this.subject = content.subject
    this.effective_from = content.effective_from
    this.effective_until = content.effective_until
    this.readers = content.readers
    this.sources = content.sources
    Object.freeze(this)
  }

  /**
   * 有効期間の終わりが始まりより後で、読む人と出典が重ならないか。要約、決定の記録、推論による資料は出典を持つ。
   */
  static isWellFormed(
    this: void,
    props: Readonly<{
      kind: string
      origin: string
      effective_from: string
      effective_until: string | null
      readers: readonly string[]
      sources: ReadonlyArray<{ id: string }>
    }>,
  ) {
    return (
      (!props.effective_until || props.effective_until > props.effective_from) &&
      new Set(props.readers).size === props.readers.length &&
      hasUniqueKeys(props.sources, (source) => source.id) &&
      (!["summary", "decision"].includes(props.kind) || props.sources.length > 0) &&
      (props.origin !== "inference" || props.sources.length > 0)
    )
  }

  /**
   * 決定の記録か。権限者が確定した手順を指す記録なので、ほかの資料と違い、理由を省けず、撤回を戻せず、消せない。
   */
  get isDecision() {
    return this.kind === "decision"
  }

  /** 前の内容の出典を全部残しているか。出典は足せるが、外せない。 */
  keepsSourcesOf(previous: ArticleContentValue) {
    return previous.sources.every((prior) => this.sources.some((source) => source.id === prior.id))
  }
}
