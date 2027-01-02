import { z } from "zod"
import { hasTwelveDigits, omitKeys } from "@open-base/core/lib/utils"
import { ArticleContentValue } from "@open-base/core/knowledge/document/domain/values/article-content.value"

type Props = Readonly<{
  id: string
  expected_revision: number
  action: "draft" | "publish" | "verify" | "dispute" | "withdraw"
  content?:
    | Readonly<{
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
    | undefined
  reason?: string | undefined
}>

/** 利用者が送る資料の一つの版。下書きだけが内容を持ち、公開、確認、異議、撤回は前の版の内容に対して行う。 */
export class ArticleChangeValue {
  private static readonly schema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    action: z.enum(["draft", "publish", "verify", "dispute", "withdraw"]),
    /** 理由。省ける。書いたときは版に残す。決定の記録（`decision`）は省けない。 */
    reason: z.string().trim().min(1).max(500).optional(),
  })

  readonly id
  readonly expected_revision
  readonly action
  declare readonly content?: ArticleContentValue
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = ArticleChangeValue.schema.parse(omitKeys(props, ["content"]))

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.action = value.action

    if (props.content !== undefined) {
      this.content = new ArticleContentValue(props.content)
    }

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    if (!ArticleChangeValue.isWellFormed(this)) {
      throw new Error("invalid article")
    }

    Object.freeze(this)
  }

  /** 下書きだけが内容を持ち、自分を出典に挙げないか。 */
  static isWellFormed(
    this: void,
    props: Readonly<{
      id: string
      action: string
      content?: Readonly<{ sources: ReadonlyArray<{ id: string }> }> | undefined
    }>,
  ) {
    return (
      (props.action === "draft") === (props.content !== undefined) &&
      !props.content?.sources.some((source) => source.id === props.id)
    )
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 保存する自由記述を検査する。過去の版は読み出して訂正・消去できるよう、復元時には適用しない。 */
  static acceptsText(this: void, props: Props) {
    return !hasTwelveDigits(
      props.reason,
      props.content?.name,
      props.content?.body,
      props.content?.attribution,
      props.content?.subject,
      ...(props.content?.sources.map((source) => source.locator) ?? []),
    )
  }
}
