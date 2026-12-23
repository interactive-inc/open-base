import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { EraseExpiredHealthRecords } from "@open-base/core/safety/health/application/erase-expired-health-records"
import { HealthErasureRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-erasure.repository"

const id = z.uuid().lowercase()

/** 消去の引き渡しの依頼。個人情報の請求の対応の記録の識別子を根拠に持つ。 */
const healthErasureCommandSchema = z.strictObject({
  employee_id: id,
  privacy_action_id: id,
})
type HealthErasureCommand = z.infer<typeof healthErasureCommandSchema>

/**
 * 個人情報の請求の消去から健康の記録の消去を受ける公開操作。合成側（`apps/web`）が個人情報の請求の消去の対応を記録する
 * 前に呼び、結果を対応の記録に写す。消した数が一つ以上なら消した、残した記録だけなら保存の期間（`retention_period`）に
 * よる消せない理由、どちらも無ければ消すものが無かったとする。写し方は入口が持つ。
 * 消去を求めた主体、要求、権限を確かめる文は、合成側が `c` の `withRevisionAccess` に設定する。
 * 同じ従業員について何度呼んでも、消した記録は二度と見つからず、残した記録だけを数え直す。
 */
export class HealthErasure {
  private readonly operation: EraseExpiredHealthRecords
  constructor(c: Context) {
    this.operation = new EraseExpiredHealthRecords(c, {
      erasuresRepository: new HealthErasureRepository(c),
    })

    Object.freeze(this)
  }

  erase(
    command: HealthErasureCommand,
    context: Readonly<{ today: string; decidedByHuman: boolean }>,
  ) {
    return this.operation.execute({ ...healthErasureCommandSchema.parse(command), context })
  }
}
