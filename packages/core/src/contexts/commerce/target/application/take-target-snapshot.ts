import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { TargetSnapshotEntity } from "@open-base/core/commerce/target/domain/entities/target-snapshot.entity"
import type { TargetOutlookAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-outlook.adapter"
import { TargetSnapshotRequestValue } from "@open-base/core/commerce/target/domain/values/target-snapshot-request.value"

type Deps = Readonly<{
  targetSnapshotRepository: TargetSnapshotRepository
  targetOutlookAdapter: TargetOutlookAdapter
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
  /** その日付にある部署と、その親。 */
  organizationUnits: ReadonlyArray<Readonly<{ id: string; parentId: string | null }>>
}>

/**
 * 今の見通しを写しとして一度だけ記録する。同じ冪等キーの再送は保存済みの写しを返し、指示が違えば拒否する。写しは読んだ
 * 目標と商談の版を指し、保存までに目標の版が足されていればtriggerが拒否する。数えた件数では断らず、写しが一つの
 * 記録に入らない大きさのときだけ、保存する台帳が `record_too_large` で断る。
 */
export class TakeTargetSnapshot {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const request = new TargetSnapshotRequestValue({
      id: props.id,
      target_id: props.target_id,
      target_revision: props.target_revision,
      reason: props.reason,
    })

    const replay = await this.deps.targetSnapshotRepository.replay(props.id, props.key)

    if (replay) {
      return replay.request.equals(request)
        ? { id: replay.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const built = await this.deps.targetOutlookAdapter.execute({
      targetId: props.target_id,
      access: "manage",
      employeeId: props.employeeId,
      asOf: props.asOf,
      asOfDate: props.asOfDate,
      organizationUnits: props.organizationUnits,
    })

    if (built instanceof ApplicationError) {
      return built
    }

    const snapshot = TargetSnapshotEntity.take(request, {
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
