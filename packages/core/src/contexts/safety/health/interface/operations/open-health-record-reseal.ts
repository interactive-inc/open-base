import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  ResealHealthRecords,
  type HealthResealActor,
} from "@open-base/core/safety/health/application/reseal-health-records"
import { HealthRecordResealAdapter } from "@open-base/core/safety/health/infrastructure/adapters/health-record-reseal.adapter"
import { HealthAccessEventRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"
import type { HealthRecordSealer } from "@open-base/core/safety/health/interface/ports/health-record-sealer"

/**
 * 鍵を替えた後に、古い鍵で暗号化した健康の記録の版を今の鍵で暗号化し直す公開操作。合成側が、配備を運用する人の本人で
 * あることと、古い鍵と今の鍵の両方を持つ鍵の一覧（`HEALTH_RECORD_KEYS`）を確かめて渡す。HTTP、CLI、MCPの入口は
 * 持たない。`reseal` を残りが0になるまで呼び、`count` で古い鍵の識別子を使う行が0になったことを確かめてから、古い鍵を
 * 一覧から外す。
 */
export class HealthRecordReseal {
  private readonly records: HealthRecordResealAdapter
  private readonly operation: ResealHealthRecords
  constructor(c: Context, sealer: HealthRecordSealer) {
    this.records = new HealthRecordResealAdapter(c)

    this.operation = new ResealHealthRecords(c, {
      sealer,
      healthRecordResealAdapter: this.records,
      eventsRepository: new HealthAccessEventRepository(c),
    })

    Object.freeze(this)
  }

  count(keyId: number) {
    return this.records.count(keyId)
  }

  reseal(input: Readonly<{ fromKeyId: number; limit: number }>, actor: HealthResealActor) {
    return this.operation.execute({ ...input, actor })
  }
}
