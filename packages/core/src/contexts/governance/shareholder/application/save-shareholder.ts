import {
  shareholderCommandSchema,
  type ShareholderCommand,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"
import { ShareholderEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder.entity"
import type { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"

type Context = Readonly<{ shareholders: Pick<ShareholderRepository, "load" | "save"> }>

/**
 * 株主名簿の記載の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。氏名と住所は受け取った
 * まま残し、社外の人物や従業員を探して結び付けることはしない。版の競合は保存の側で後の方を取り消す。
 */
export async function saveShareholder(c: Context, input: ShareholderCommand, key: string) {
  const command = shareholderCommandSchema.parse(input)
  const { replay, latest } = await c.shareholders.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const shareholder = ShareholderEntity.change(latest, command)
  if (typeof shareholder === "string") return shareholder
  return c.shareholders.save(shareholder, key)
}
