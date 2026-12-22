import type { Context } from "@open-base/core/lib/database/execution-context"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import { healthRecordRevisions as records } from "@open-base/core/database/schema/safety/health/health"
import { HealthAccessEventRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"
import { countSealedRows } from "@open-base/core/lib/d1/count-sealed-rows"
import { resealSealedRows } from "@open-base/core/lib/d1/reseal-sealed-rows"
import type { SealedRowsTarget } from "@open-base/core/lib/d1/sealed-rows-target"

/** 封筒を持つ表。記録の版の暗号文は記録の識別子と版に結び付く。 */
const TARGETS: ReadonlyArray<SealedRowsTarget> = [
  {
    table: records,
    column: records.snapshotJson,
    id: records.recordId,
    revision: records.revision,
  },
]

/**
 * 健康の記録の版を古い鍵から今の鍵へ暗号化し直し、鍵の識別子を使う行を数える。中身を開くのは暗号化し直す間だけで、
 * 返すのは表の名前と行の数だけ。消去した記録の版は残っていないので数えない。
 */
export class HealthRecordResealAdapter {
  constructor(private readonly c: Context) {}

  /** 鍵の識別子を使う行の数を返す。 */
  count(keyId: number) {
    return countSealedRows(this.c.env.DB, TARGETS, keyId)
  }

  /** 元の鍵の識別子を使う行を `limit` 行まで暗号化し直し、同じバッチで閲覧の記録に、元と今の鍵の識別子と行の数だけを残す。 */
  reseal(
    input: Readonly<{ fromKeyId: number; limit: number }>,
    actor: Readonly<{ accountId: string; requestId: string; now: Date }>,
    sealer: JsonSealer,
  ) {
    return resealSealedRows({ db: this.c.env.DB, sealer: sealer }, TARGETS, input, (reseal) =>
      new HealthAccessEventRepository(this.c).prepare({
        accountId: actor.accountId,
        requestId: actor.requestId,
        occurredAt: actor.now,
        action: "resealed",
        reseal,
      }),
    )
  }
}
