import {
  shareClassCommandSchema,
  type ShareClassCommand,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"
import { ShareClassEntity } from "@open-base/core/governance/shareholder/domain/entities/share-class.entity"
import type { ShareClassRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/share-class.repository"
import type { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"

type Context = Readonly<{
  classes: Pick<ShareClassRepository, "load" | "save">
  movements: Pick<ShareholderMovementRepository, "readLatestEffectiveOn">
}>

/**
 * 株式の種類の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。有効日は前の版と、記録済みの
 * 異動の最後の有効日より前にしない。同時に足された異動との前後はtriggerが保存の時に確かめる。
 */
export async function saveShareClass(c: Context, input: ShareClassCommand, key: string) {
  const command = shareClassCommandSchema.parse(input)
  const { replay, latest } = await c.classes.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const latestMovementOn = await c.movements.readLatestEffectiveOn()
  const shareClass = ShareClassEntity.change(latest, command, { latestMovementOn })
  if (typeof shareClass === "string") return shareClass
  return c.classes.save(shareClass, key)
}
