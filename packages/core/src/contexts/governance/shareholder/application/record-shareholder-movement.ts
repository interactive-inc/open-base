import {
  shareholderMovementCommandSchema,
  type ShareholderMovementCommand,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"
import { ShareholderMovementEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-movement.entity"
import type { ShareClassRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/share-class.repository"
import type { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import type { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"

type Context = Readonly<{
  movements: Pick<ShareholderMovementRepository, "load" | "readAll" | "requireCount" | "save">
  classes: Pick<ShareClassRepository, "readAll">
  shareholders: Pick<ShareholderRepository, "readAll">
}>

/** 合成側が用意する、会社の今日、要求の主体、株券発行会社かの設定。 */
export type ShareholderMovementPreparation = Readonly<{
  today: string
  decidedByHuman: boolean
  certificatesIssued: boolean
}>

/**
 * 株式の異動を一件記録する。同じ冪等キーの再送は記録済みの異動を返し、内容が違えば拒否する。同じ識別子の異動は足さ
 * ない。記録済みの異動、種類、記載を読んで持株と種類の合計を確かめ、読んだ異動の数が保存の時にも変わっていないことを
 * 同じバッチで確かめる。持株が負になる異動と種類の合計が合わない異動はtriggerも拒む。
 */
export async function recordShareholderMovement(
  c: Context,
  input: ShareholderMovementCommand,
  key: string,
  preparation: ShareholderMovementPreparation,
) {
  const command = shareholderMovementCommandSchema.parse(input)
  const { replay, existing } = await c.movements.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if (existing) return "shareholder_movement_exists"
  const [movements, classes, shareholders] = await Promise.all([
    c.movements.readAll(),
    c.classes.readAll(),
    c.shareholders.readAll(),
  ])
  const movement = ShareholderMovementEntity.record(command, {
    ...preparation,
    movements,
    classes,
    shareholders,
  })
  if (typeof movement === "string") return movement
  return c.movements.save(movement, key, [c.movements.requireCount(movements.length)])
}
