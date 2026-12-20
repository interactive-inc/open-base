import {
  resolutionInspectionCommandSchema,
  type ResolutionInspectionCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import {
  ResolutionInspectionEntity,
  type ResolutionInspectionContext,
} from "@open-base/core/governance/resolution/domain/entities/resolution-inspection.entity"
import type { ResolutionInspectionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-inspection.repository"

type Context = Readonly<{
  inspections: Pick<ResolutionInspectionRepository, "load" | "save" | "isKnownTarget">
}>

/**
 * 議事録か決議の省略の書面の閲覧と謄写の請求の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 請求の対象が記録されていなければ記録しない。拒んだ記録は人の本人だけが残せる。版の競合は保存の側で後の方を取り消す。
 */
export async function saveResolutionInspection(
  c: Context,
  input: ResolutionInspectionCommand,
  key: string,
  preparation: ResolutionInspectionContext,
) {
  const command = resolutionInspectionCommandSchema.parse(input)
  const { replay, latest } = await c.inspections.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const inspection = ResolutionInspectionEntity.change(latest, command, preparation)
  if (typeof inspection === "string") return inspection
  if (!(await c.inspections.isKnownTarget(command.target)))
    return command.target.type === "minutes"
      ? "resolution_minutes_not_found"
      : "resolution_written_not_found"
  return c.inspections.save(inspection, key)
}
