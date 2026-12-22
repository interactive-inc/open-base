import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  healthErasureCommandSchema,
  type HealthErasureCommand,
} from "@open-base/core/safety/health/interface/health-erasure-command"
import { EraseExpiredHealthRecords } from "@open-base/core/safety/health/application/erase-expired-health-records"
import {
  HealthErasureRepository,
  type HealthErasureAccess,
} from "@open-base/core/safety/health/infrastructure/repositories/health-erasure.repository"

/**
 * 個人情報の請求の消去から健康の記録の消去を受ける公開操作。合成側（`apps/web`）が個人情報の請求の消去の対応を記録する
 * 前に呼び、結果を対応の記録に写す。消した数が一つ以上なら消した、残した記録だけなら保存の期間（`retention_period`）に
 * よる消せない理由、どちらも無ければ消すものが無かったとする。業務context同士は依存しないため、写し方は合成側が持つ。
 * 同じ従業員について何度呼んでも、消した記録は二度と見つからず、残した記録だけを数え直す。
 */
export class HealthErasure {
  private readonly operation: EraseExpiredHealthRecords
  constructor(c: Context, access: HealthErasureAccess) {
    this.operation = new EraseExpiredHealthRecords(c, {
      access,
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
