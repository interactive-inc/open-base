import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"
import type { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import type { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import { TargetSnapshotEntity } from "@open-base/core/commerce/target/domain/entities/target-snapshot.entity"
import {
  buildTargetOutlook,
  type TargetSalesSource,
} from "@open-base/core/commerce/target/lib/build-target-outlook"

type Deps = Readonly<{
  targetRepository: TargetRepository
  targetProbabilityRepository: TargetProbabilityRepository
  targetSnapshotRepository: TargetSnapshotRepository
}> &
  TargetSalesSource<WriteEffect>

type Props = Readonly<{
  id: string
  target_id: string
  target_revision: number
  reason?: string | undefined
  key: string
}>

/**
 * 今の見通しを写しとして一度だけ記録する。同じ冪等キーの再送は保存済みの写しを返し、指示が違えば拒否する。写しは読んだ
 * 目標、確度、商談、受注の版を指し、保存までにどれかが変われば同じバッチで取り消す。
 */
export class TakeTargetSnapshot {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const replay = await this.deps.targetSnapshotRepository.replay(props.id, props.key)
    if (replay) {
      const stored = omitKeys(replay, ["expected_revision", "taken_by", "outlook"])
      return sameJson(stored, omitKeys(props, ["key"]))
        ? { id: props.id, revision: 1 }
        : new ConflictError("idempotency_key_reused")
    }
    const built = await buildTargetOutlook(this.deps, props.target_id, "manage")
    if (built instanceof ApplicationError) return built
    const snapshot = TargetSnapshotEntity.take(omitKeys(props, ["key"]), {
      employeeId: this.deps.employeeId,
      target: built.target,
      outlook: built.outlook,
    })
    if (snapshot instanceof ApplicationError) return snapshot
    return this.deps.targetSnapshotRepository.save(snapshot, props.key, [
      this.deps.targetRepository.requireManageable(
        props.target_id,
        built.target.revision,
        this.deps.employeeId,
      ),
      this.deps.targetProbabilityRepository.requireUnchanged(
        built.probability.record.id,
        built.probability.revision,
      ),
      ...built.guards,
    ])
  }
}
