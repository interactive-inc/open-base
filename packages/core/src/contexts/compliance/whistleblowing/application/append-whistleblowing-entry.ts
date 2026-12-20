import {
  whistleblowingEntrySchema,
  type WhistleblowingEntry,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { WhistleblowingEntryEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-entry.entity"
import type { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import type { WhistleblowingEntryRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-entry.repository"

type Context = Readonly<{
  reports: Pick<WhistleblowingReportRevisionRepository, "readState">
  entries: Pick<WhistleblowingEntryRepository, "load" | "readCorrected" | "save">
}>

/**
 * 担当者が通報に記録を一件足す。同じ冪等キーの再送は記録済みの記録を返し、内容が違えば拒否する。同じ識別子の記録は
 * 足さない。受け持たない種類の通報と無い通報は同じく見つからないとする。訂正は同じ通報の同じ種類の記録を一度だけ
 * 指し、元の記録は残す。暗号化した本文を開けないか暗号化できなければ、書かずに
 * `whistleblowing_content_unavailable` を返す。
 */
export async function appendWhistleblowingEntry(
  c: Context,
  input: WhistleblowingEntry,
  key: string,
  context: Readonly<{ today: string; decidedByHuman: boolean }>,
) {
  const command = whistleblowingEntrySchema.parse(input)
  if (!context.decidedByHuman) return "whistleblowing_human_handler_required"
  const loaded = await c.entries.load(command.id, key)
  if (loaded instanceof Error) return "whistleblowing_content_unavailable"
  const { replay, existing } = loaded
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if (existing) return "whistleblowing_entry_exists"
  const state = await c.reports.readState(command.report_id)
  if (state instanceof Error) return "whistleblowing_content_unavailable"
  if (!state) return "whistleblowing_report_not_found"
  const correction =
    command.corrects_id === null
      ? { corrected: null, alreadyCorrected: false }
      : await c.entries.readCorrected(command.corrects_id)
  if (correction instanceof Error) return "whistleblowing_content_unavailable"
  const entry = WhistleblowingEntryEntity.append(command, { today: context.today, ...correction })
  if (typeof entry === "string") return entry
  return c.entries.save(entry, key, [])
}
