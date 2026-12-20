import {
  targetSnapshotCommandSchema,
  type TargetSnapshotCommand,
} from "@open-base/core/commerce/target/domain/target-command"
import { TargetSnapshotEntity } from "@open-base/core/commerce/target/domain/entities/target-snapshot.entity"
import {
  buildTargetOutlook,
  type TargetOutlookContext,
  type TargetOutlookPreparation,
} from "@open-base/core/commerce/target/application/outlook/lib/build-target-outlook"
import type { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import type { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import type { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"

type Context = TargetOutlookContext &
  Readonly<{
    targets: Pick<TargetRepository, "latest" | "requireManageable">
    probabilities: Pick<TargetProbabilityRepository, "forPeriod" | "requireUnchanged">
    snapshots: Pick<TargetSnapshotRepository, "replay" | "save">
  }>

/**
 * 今の見通しを写しとして一度だけ記録する。同じ冪等キーの再送は保存済みの写しを返し、指示が違えば拒否する。写しは読んだ
 * 目標、確度、商談、受注の版を指し、保存までにどれかが変われば同じバッチで取り消す。
 */
export async function takeTargetSnapshot(
  c: Context,
  input: TargetSnapshotCommand,
  key: string,
  preparation: TargetOutlookPreparation,
) {
  const command = targetSnapshotCommandSchema.parse(input)
  const replay = await c.snapshots.replay(command.id, key)
  if (replay) {
    const { expected_revision: _e, taken_by: _t, outlook: _o, ...stored } = replay
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: command.id, revision: 1 }
      : "idempotency_key_reused"
  }
  const built = await buildTargetOutlook(c, command.target_id, preparation, "manage")
  if (typeof built === "string") return built
  const snapshot = TargetSnapshotEntity.take(command, {
    employeeId: preparation.employeeId,
    target: built.target,
    outlook: built.outlook,
  })
  if (typeof snapshot === "string") return snapshot
  return c.snapshots.save(snapshot, key, [
    c.targets.requireManageable(command.target_id, built.target.revision, preparation.employeeId),
    c.probabilities.requireUnchanged(built.probability.record.id, built.probability.revision),
    ...built.guards,
  ])
}
