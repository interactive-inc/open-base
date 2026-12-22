import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ShareClassRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/share-class.repository"
import type { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ShareClassEntity } from "@open-base/core/governance/shareholder/domain/entities/share-class.entity"

type Deps = Readonly<{
  classesRepository: ShareClassRepository
  movementsRepository: ShareholderMovementRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  issued_shares: number
  effective_on: string
  reason: string
  key: string
}>

/**
 * 株式の種類の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。有効日は前の版と、記録済みの
 * 異動の最後の有効日より前にしない。同時に足された異動との前後はtriggerが保存の時に確かめる。
 */
export class RecordShareClass {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.classesRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    const latestMovementOn = await this.deps.movementsRepository.readLatestEffectiveOn()
    const shareClass = ShareClassEntity.change(latest, omitKeys(props, ["key"]), {
      latestMovementOn,
    })
    if (shareClass instanceof ApplicationError) return shareClass
    return this.deps.classesRepository.save(shareClass, props.key)
  }
}
