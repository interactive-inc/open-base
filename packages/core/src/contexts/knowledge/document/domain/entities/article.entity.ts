import { z } from "zod"
import {
  articleContentSchema,
  articleCommandSchema,
  type ArticleCommand,
} from "@open-base/core/knowledge/document/domain/article-command"

export const articleSnapshotSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().nonnegative(),
  owner_id: z.uuid(),
  action: articleCommandSchema.shape.action,
  reason: z.string(),
  editor_id: z.uuid(),
  content: articleContentSchema,
  content_revision: z.number().int().positive(),
  status: z.enum(["draft", "published", "withdrawn"]),
  verification: z.enum(["unchecked", "verified", "disputed"]),
  reviewer_id: z.uuid().nullable(),
})
export type ArticleSnapshot = z.infer<typeof articleSnapshotSchema>

export class ArticleEntity {
  private constructor(readonly snapshot: Readonly<ArticleSnapshot>) {}
  static change(
    previous: ArticleSnapshot | null,
    input: ArticleCommand,
    employeeId: string,
    canVerify: boolean,
  ) {
    const { id, expected_revision, action, content, reason } = articleCommandSchema.parse(input)
    if (
      previous
        ? previous.id !== id ||
          previous.expected_revision + 1 !== expected_revision ||
          previous.status === "withdrawn"
        : expected_revision !== 0
    )
      return null
    const change = { id, expected_revision, action, reason, editor_id: employeeId }
    if (action === "draft" && content) {
      if ((previous && previous.owner_id !== employeeId) || content.readers.includes(employeeId))
        return null
      if (
        previous?.content.sources.some(
          (prior) => !content.sources.some((source) => source.id === prior.id),
        )
      )
        return null
      return new ArticleEntity({
        ...change,
        owner_id: employeeId,
        content,
        content_revision: expected_revision + 1,
        status: "draft",
        verification: "unchecked",
        reviewer_id: null,
      })
    }
    if (!previous) return null
    if (action === "verify" || action === "dispute") {
      if (
        !canVerify ||
        previous.owner_id === employeeId ||
        !previous.content.readers.includes(employeeId) ||
        previous.status !== "published"
      )
        return null
      return new ArticleEntity({
        ...previous,
        ...change,
        verification: action === "verify" ? "verified" : "disputed",
        reviewer_id: employeeId,
      })
    }
    if (employeeId !== previous.owner_id) return null
    if (action === "withdraw")
      return new ArticleEntity({ ...previous, ...change, status: "withdrawn" })
    if (action !== "publish" || previous.status !== "draft") return null
    return new ArticleEntity({ ...previous, ...change, status: "published" })
  }
}
