import {
  whistleblowingReportRevisionSchema,
  type WhistleblowingReportRevision,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { WhistleblowingReportRevisionEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-report.entity"
import type { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"

type Context = Readonly<{
  reports: Pick<
    WhistleblowingReportRevisionRepository,
    "load" | "readState" | "requireRevision" | "save"
  >
}>

/**
 * 担当者が通報の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。受け持たない種類の通報と
 * 無い通報は同じく見つからないとし、読んだ版が保存の時にも最新であることを同じバッチで確かめる。暗号化した理由を
 * 開けないか暗号化できなければ、書かずに `whistleblowing_content_unavailable` を返す。
 */
export async function changeWhistleblowingReport(
  c: Context,
  input: WhistleblowingReportRevision,
  key: string,
  context: Readonly<{ decidedByHuman: boolean }>,
) {
  const command = whistleblowingReportRevisionSchema.parse(input)
  const replay = await c.reports.load(command.id, key)
  if (replay instanceof Error) return "whistleblowing_content_unavailable"
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const state = await c.reports.readState(command.id)
  if (state instanceof Error) return "whistleblowing_content_unavailable"
  if (!state) return "whistleblowing_report_not_found"
  if (state.revision !== command.expected_revision) return "catalog_write_conflict"
  const revision = WhistleblowingReportRevisionEntity.change(state.status, command, context)
  if (typeof revision === "string") return revision
  return c.reports.save(revision, key, [c.reports.requireRevision(command.id, state.revision)])
}
