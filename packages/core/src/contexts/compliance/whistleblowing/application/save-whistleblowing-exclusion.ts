import {
  whistleblowingExclusionSchema,
  type WhistleblowingExclusion,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { WhistleblowingExclusionEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-exclusion.entity"
import type { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import type { WhistleblowingExclusionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-exclusion.repository"

type Context = Readonly<{
  reports: Pick<WhistleblowingReportRevisionRepository, "readState">
  exclusions: Pick<
    WhistleblowingExclusionRepository,
    "load" | "hasOpen" | "requireRevision" | "save"
  >
}>

/** 合成側が確かめて渡す値。 */
export type WhistleblowingExclusionPreparation = Readonly<{
  actorEmployeeId: string
  decidedByHuman: boolean
  /** 外す従業員が、取り下げも解除もしていない指定（案を含む）を持つか。 */
  isDesignated: (employeeId: string) => Promise<boolean>
}>

/**
 * 担当者が通報から担当者を外すか、外したことを取り消す。記録する担当者は受け持つ種類の通報から外されていない人で、
 * 受け持たない種類の通報、外された通報、無い通報は同じく見つからないとする。同じ冪等キーの再送は保存済みの版を
 * 返し、内容が違えば拒否する。読んだ版と、同じ通報で同じ従業員を外したままの記録が無いことは保存と同じバッチの
 * 文とtriggerで確かめる。暗号化した理由を開けないか暗号化できなければ、書かずに
 * `whistleblowing_content_unavailable` を返す。
 */
export async function saveWhistleblowingExclusion(
  c: Context,
  input: WhistleblowingExclusion,
  key: string,
  preparation: WhistleblowingExclusionPreparation,
) {
  const command = whistleblowingExclusionSchema.parse(input)
  const loaded = await c.exclusions.load(command.id, key)
  if (loaded instanceof Error) return "whistleblowing_content_unavailable"
  const { replay, current } = loaded
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const state = await c.reports.readState(command.report_id)
  if (state instanceof Error) return "whistleblowing_content_unavailable"
  if (!state) return "whistleblowing_report_not_found"
  // 記録の通報は、要求の通報（合成側が外されていないことを確かめた通報）と同じでなければならない。
  if (current && current.snapshot.report_id !== command.report_id)
    return "whistleblowing_exclusion_content_fixed"
  if ((current?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  const fresh = current === null
  const exclusion = WhistleblowingExclusionEntity.change(current?.snapshot ?? null, command, {
    actorEmployeeId: preparation.actorEmployeeId,
    decidedByHuman: preparation.decidedByHuman,
    targetDesignated:
      fresh && command.employee_id !== preparation.actorEmployeeId
        ? await preparation.isDesignated(command.employee_id)
        : false,
    openExists: fresh ? await c.exclusions.hasOpen(command.report_id, command.employee_id) : false,
  })
  if (typeof exclusion === "string") return exclusion
  return c.exclusions.save(exclusion, key, [
    c.exclusions.requireRevision(command.id, command.expected_revision),
  ])
}
