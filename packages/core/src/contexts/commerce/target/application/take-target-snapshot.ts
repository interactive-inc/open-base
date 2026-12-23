import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"
import type { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import type { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { TargetSnapshotEntity } from "@open-base/core/commerce/target/domain/entities/target-snapshot.entity"
import type { TargetSalesAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-sales.adapter"
import { BuildTargetOutlook } from "@open-base/core/commerce/target/interface/queries/build-target-outlook"
import { TargetSnapshotRequestValue } from "@open-base/core/commerce/target/domain/values/target-snapshot-request.value"

type Deps = Readonly<{
  targetRepository: TargetRepository
  targetProbabilityRepository: TargetProbabilityRepository
  targetSnapshotRepository: TargetSnapshotRepository
  targetSalesAdapter: TargetSalesAdapter
}>

type Props = Readonly<{
  id: string
  target_id: string
  target_revision: number
  reason?: string | undefined
  key: string
  /** 記録する人の従業員。 */
  employeeId: string
  asOf: string
  asOfDate: string
  timeZone: string
  /** 商談と受注を読む権限があるか。 */
  canReadSales: boolean
}>

/**
 * 今の見通しを写しとして一度だけ記録する。同じ冪等キーの再送は保存済みの写しを返し、指示が違えば拒否する。写しは読んだ
 * 目標、確度、商談、受注の版を指し、保存までに目標の版が足されていればtriggerが拒否する。
 */
export class TakeTargetSnapshot {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, [
      "key",
      "employeeId",
      "asOf",
      "asOfDate",
      "timeZone",
      "canReadSales",
    ])

    const replay = await this.deps.targetSnapshotRepository.replay(props.id, props.key)

    if (replay) {
      const stored = omitKeys(replay, ["expected_revision", "taken_by", "outlook"])

      return sameJson(stored, command)
        ? { id: props.id, revision: 1 }
        : new ConflictError("idempotency_key_reused")
    }

    const built = await new BuildTargetOutlook(this.deps).execute({
      targetId: props.target_id,
      access: "manage",
      employeeId: props.employeeId,
      asOf: props.asOf,
      asOfDate: props.asOfDate,
      timeZone: props.timeZone,
      canReadSales: props.canReadSales,
    })

    if (built instanceof ApplicationError) {
      return built
    }

    const snapshot = TargetSnapshotEntity.take(new TargetSnapshotRequestValue(command), {
      employeeId: props.employeeId,
      target: built.target,
      outlook: built.outlook,
    })

    if (snapshot instanceof ApplicationError) {
      return snapshot
    }

    return this.deps.targetSnapshotRepository.save(snapshot, props.key)
  }
}
