import { requireProjectUnreferenced } from "@open-base/core/work/plan/interface/queries/require-project-unreferenced"
import type { ClientProjectDeletionPreparation } from "@open-base/core/work/project/application/delete-client-project"

/**
 * 案件を消すときに、工程と作業報告の公開の文で、どの版もその案件を指していないことを削除と同じバッチで確かめる。業務
 * context同士は直接依存しないため、合成側が並べる。
 */
export function prepareProjectDeletion(db: D1Database): ClientProjectDeletionPreparation {
  return { unreferenced: (projectId) => [requireProjectUnreferenced(db, projectId)] }
}
