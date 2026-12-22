import type { Context } from "@open-base/core/lib/database/execution-context"
import { RequireProjectUnreferenced } from "@open-base/core/work/plan/interface/queries/require-project-unreferenced"
import type { ClientProjectDeletionReferences } from "@open-base/core/work/project/application/delete-client-project"

/**
 * 案件を消すときに、工程と作業報告の公開の文で、どの版もその案件を指していないことを削除と同じバッチで確かめる。業務
 * context同士は直接依存しないため、合成側が並べる。
 */
export function projectDeletionGuards(
  c: Context,
): ClientProjectDeletionReferences<D1PreparedStatement> {
  return {
    unreferenced: (projectId) => [new RequireProjectUnreferenced(c).execute({ projectId })],
  }
}
