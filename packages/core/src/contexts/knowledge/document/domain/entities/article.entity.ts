import { z } from "zod"
import { articleRules } from "@open-base/core/knowledge/document/lib/article-rules"
import { ArticleChangeValue } from "@open-base/core/knowledge/document/domain/values/article-change.value"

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

const snapshotSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().nonnegative(),
  owner_id: z.uuid(),
  action: z.enum(["draft", "publish", "verify", "dispute", "withdraw"]),
  reason: z.string().optional(),
  editor_id: z.uuid(),
  content: contentSchema,
  content_revision: z.number().int().positive(),
  status: z.enum(["draft", "published", "withdrawn"]),
  verification: z.enum(["unchecked", "verified", "disputed"]),
  reviewer_id: z.uuid().nullable(),
})

type ArticleSnapshot = z.infer<typeof snapshotSchema>

type ArticleContent = z.infer<typeof contentSchema>

type Props = Readonly<{
  id: string
  baseRevision: number
  ownerId: string
  action: "draft" | "publish" | "verify" | "dispute" | "withdraw"
  editorId: string
  content: ArticleContent
  contentRevision: number
  status: "withdrawn" | "draft" | "published"
  verification: "verified" | "unchecked" | "disputed"
  reviewerId: string | null
  reason: string | undefined
}>

export class ArticleEntity {
  readonly id
  readonly baseRevision
  readonly ownerId
  readonly action
  readonly editorId
  readonly content
  readonly contentRevision
  readonly status
  readonly verification
  readonly reviewerId
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.ownerId = props.ownerId
    this.action = props.action
    this.editorId = props.editorId
    this.content = props.content
    this.contentRevision = props.contentRevision
    this.status = props.status
    this.verification = props.verification
    this.reviewerId = props.reviewerId
    this.reason = props.reason
    Object.freeze(this)
  }
  /**
   * 決定の記録（`decision`）か。権限者が確定した手順を指す記録なので、ほかの資料と違い、理由を省けず、撤回を戻せず、消せない。
   * 決定の記録は下書きを足しても別の種類に変えないので、最新の版で決まる。
   */
  static isDecision(content: Readonly<{ kind: string }> | undefined) {
    return content?.kind === "decision"
  }

  private static fromVersion(fields: ArticleSnapshot) {
    const version = snapshotSchema.parse(fields)

    return new ArticleEntity({
      id: version.id,
      baseRevision: version.expected_revision,
      ownerId: version.owner_id,
      action: version.action,
      editorId: version.editor_id,
      content: version.content,
      contentRevision: version.content_revision,
      status: version.status,
      verification: version.verification,
      reviewerId: version.reviewer_id,
      reason: version.reason,
    })
  }

  static change(
    previous: ArticleSnapshot | null,
    input: ArticleChangeValue,
    employeeId: string,
    canVerify: boolean,
  ) {
    const parsed = new ArticleChangeValue(input)
    const content = parsed.content

    if (
      previous
        ? previous.id !== parsed.id ||
          previous.expected_revision + 1 !== parsed.expected_revision ||
          // 撤回は、決定の記録でない資料の作成者が下書きを足して戻せる。決定の記録の撤回は戻せない。
          (previous.status === "withdrawn" &&
            (parsed.action !== "draft" ||
              previous.owner_id !== employeeId ||
              ArticleEntity.isDecision(previous.content) ||
              ArticleEntity.isDecision(content)))
        : parsed.expected_revision !== 0
    ) {
      return null
    }

    if (
      parsed.reason === undefined &&
      (ArticleEntity.isDecision(previous?.content) || ArticleEntity.isDecision(content))
    ) {
      return null
    }

    const change = {
      id: parsed.id,
      expected_revision: parsed.expected_revision,
      action: parsed.action,
      reason: parsed.reason,
      editor_id: employeeId,
    }

    if (parsed.action === "draft" && content) {
      if ((previous && previous.owner_id !== employeeId) || content.readers.includes(employeeId)) {
        return null
      }

      // 決定の記録は、下書きを足しても別の種類に変えない。
      if (ArticleEntity.isDecision(previous?.content) && !ArticleEntity.isDecision(content)) {
        return null
      }

      if (
        previous?.content.sources.some(
          (prior) => !content.sources.some((source) => source.id === prior.id),
        )
      ) {
        return null
      }

      return ArticleEntity.fromVersion({
        ...change,
        owner_id: employeeId,
        content,
        content_revision: parsed.expected_revision + 1,
        status: "draft",
        verification: "unchecked",
        reviewer_id: null,
      })
    }

    if (!previous) {
      return null
    }

    if (parsed.action === "verify" || parsed.action === "dispute") {
      if (
        !canVerify ||
        previous.owner_id === employeeId ||
        !previous.content.readers.includes(employeeId) ||
        previous.status !== "published"
      ) {
        return null
      }

      return ArticleEntity.fromVersion({
        ...previous,
        ...change,
        verification: parsed.action === "verify" ? "verified" : "disputed",
        reviewer_id: employeeId,
      })
    }

    if (employeeId !== previous.owner_id) {
      return null
    }

    if (parsed.action === "withdraw") {
      return ArticleEntity.fromVersion({ ...previous, ...change, status: "withdrawn" })
    }

    if (parsed.action !== "publish" || previous.status !== "draft") {
      return null
    }

    return ArticleEntity.fromVersion({ ...previous, ...change, status: "published" })
  }
}
