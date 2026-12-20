import {
  shareholderInspectionCommandSchema,
  type ShareholderInspectionCommand,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"
import {
  ShareholderInspectionEntity,
  type ShareholderInspectionContext,
} from "@open-base/core/governance/shareholder/domain/entities/shareholder-inspection.entity"
import type { ShareholderInspectionRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-inspection.repository"

type Context = Readonly<{ inspections: Pick<ShareholderInspectionRepository, "load" | "save"> }>

/**
 * 閲覧と謄写の請求の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。拒んだ記録は人の本人
 * だけが残せる。版の競合は保存の側で後の方を取り消す。
 */
export async function saveShareholderInspection(
  c: Context,
  input: ShareholderInspectionCommand,
  key: string,
  preparation: ShareholderInspectionContext,
) {
  const command = shareholderInspectionCommandSchema.parse(input)
  const { replay, latest } = await c.inspections.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const inspection = ShareholderInspectionEntity.change(latest, command, preparation)
  if (typeof inspection === "string") return inspection
  return c.inspections.save(inspection, key)
}
