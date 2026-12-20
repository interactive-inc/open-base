import {
  ArticleEntity,
  isDecisionArticle,
} from "@open-base/core/knowledge/document/domain/entities/article.entity"
import {
  articleCommandSchema,
  type ArticleCommand,
} from "@open-base/core/knowledge/document/domain/article-command"
import type { ArticleRepository } from "@open-base/core/knowledge/document/infrastructure/repositories/article.repository"

export async function saveArticle(
  repository: ArticleRepository,
  input: ArticleCommand,
  key: string,
  employeeId: string,
  canVerify: boolean,
  active: (ids: string[]) => Promise<boolean>,
) {
  const command = articleCommandSchema.parse(input)
  const { previous, replay } = await repository.load(command, key)
  if (replay) {
    const { id, expected_revision, action, content, reason } = replay.snapshot
    const same =
      command.id === id &&
      command.action === action &&
      command.expected_revision === expected_revision &&
      command.reason === reason &&
      (action !== "draft" || JSON.stringify(command.content) === JSON.stringify(content))
    return same ? { id, revision: replay.revision } : "idempotency_key_reused"
  }
  if (
    command.reason === undefined &&
    (isDecisionArticle(previous?.content) || isDecisionArticle(command.content))
  )
    return "article_reason_required"
  const entity = ArticleEntity.change(previous, command, employeeId, canVerify)
  if (!entity) return "article_unavailable"
  if (
    (command.action === "draft" || command.action === "publish") &&
    !(await active(entity.snapshot.content.readers))
  )
    return "article_unavailable"
  return repository.save(entity, key)
}
