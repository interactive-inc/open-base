import { ForbiddenError, ValidationError, type ApplicationError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { HealthRecordResealAdapter } from "@open-base/core/safety/health/infrastructure/adapters/health-record-reseal.adapter"
import type { HealthAccessEventRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { JsonSealerPort } from "@open-base/core/lib/crypto/json-sealer"
import { isResealInput, type ResealResult } from "@open-base/core/lib/crypto/reseal"

type Deps = Readonly<{
  sealer: JsonSealerPort
  healthRecordResealAdapter: HealthRecordResealAdapter
  eventsRepository: HealthAccessEventRepository
}>

/** 暗号化し直す人。合成側が配備を運用する人の本人であることを確かめて渡す。 */
export type HealthResealActor = Readonly<{
  accountId: string
  requestId: string
  now: Date
  decidedByHuman: boolean
}>

type Props = Readonly<{
  readonly fromKeyId: number
  readonly limit: number
  actor: HealthResealActor
}>

/**
 * 古い鍵で暗号化した健康の記録の版を、今の鍵で `limit` 行まで暗号化し直す。人の本人の要求だけを受ける。暗号化し直した
 * 行があれば、同じバッチで閲覧の記録に、元と今の鍵の識別子と行の数だけを残す。記録の識別子、従業員、中身は残さず、
 * 返さない。残りが0になるまで同じ入力で呼び直せ、残りが無ければ何も書かない。
 */
export class ResealHealthRecords {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ResealResult | ApplicationError> {
    if (!isResealInput(omitKeys(props, ["actor"]))) {
      return new ValidationError("暗号化し直す入力が不正です", "health_reseal_invalid")
    }

    if (!props.actor.decidedByHuman) {
      return new ForbiddenError("health_human_required")
    }

    return this.deps.healthRecordResealAdapter.reseal(
      omitKeys(props, ["actor"]),
      (reseal) =>
        this.deps.eventsRepository.prepare({
          accountId: props.actor.accountId,
          requestId: props.actor.requestId,
          occurredAt: props.actor.now,
          action: "resealed",
          reseal,
        }),
      this.deps.sealer,
    )
  }
}
