import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AlcoholDetectorEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-detector.entity"
import { AlcoholDetectorChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-detector-change.value"

type Deps = Readonly<{
  detectorsRepository: AlcoholDetectorRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  label: string
  home_base: string
  status: "in_use" | "retired"
  reason: string | null
  key: string
}>

/**
 * アルコール検知器の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。同時に足した
 * 版の衝突は版の番号で防ぐ。
 */
export class RecordAlcoholDetector {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new AlcoholDetectorChangeValue(omitKeys(props, ["key"]))

    const loaded = await this.deps.detectorsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const detector = loaded.state
      ? loaded.state.change(command)
      : AlcoholDetectorEntity.open(command)

    if (detector instanceof ApplicationError) {
      return detector
    }

    return this.deps.detectorsRepository.save(detector, props.key)
  }
}
