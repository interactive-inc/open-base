import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { AlcoholDetectorEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-detector.entity"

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
 * アルコール検知器の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。読んだ版が保存の時にも
 * 最新であることを同じバッチで確かめる。
 */
export class RecordAlcoholDetector {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.detectorsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const state = loaded.state
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((state?.revision ?? 0) !== props.expected_revision)
      return new ConflictError("catalog_write_conflict")
    const detector = AlcoholDetectorEntity.change(state?.detector ?? null, omitKeys(props, ["key"]))
    if (detector instanceof ApplicationError) return detector
    const references: WriteEffect[] = []
    if (state)
      references.push(this.deps.detectorsRepository.requireRevision(props.id, state.revision))
    return this.deps.detectorsRepository.save(detector, props.key, references)
  }
}
