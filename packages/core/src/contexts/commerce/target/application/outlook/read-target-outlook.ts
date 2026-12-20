import {
  buildTargetOutlook,
  type TargetOutlookContext,
  type TargetOutlookPreparation,
} from "@open-base/core/commerce/target/application/outlook/lib/build-target-outlook"
import { compareTargetSnapshot } from "@open-base/core/commerce/target/domain/policies/compare-target-snapshot.policy"
import type { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"

type Context = TargetOutlookContext &
  Readonly<{ snapshots: Pick<TargetSnapshotRepository, "forTarget"> }>

/** 目標の今の見通しと、取った写しの見通しを今の実績と比べた結果を返す。保存はしない。 */
export async function readTargetOutlook(
  c: Context,
  targetId: string,
  preparation: TargetOutlookPreparation,
) {
  const built = await buildTargetOutlook(c, targetId, preparation, "view")
  if (typeof built === "string") return built
  const snapshots = await c.snapshots.forTarget(targetId)
  return {
    outlook: built.outlook,
    comparisons: snapshots.map((snapshot) =>
      compareTargetSnapshot({ id: snapshot.id, outlook: snapshot.outlook }, built.outlook),
    ),
  }
}
