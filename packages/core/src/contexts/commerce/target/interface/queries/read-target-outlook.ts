import { ApplicationError } from "@open-base/core/lib/errors"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"
import { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import {
  buildTargetOutlook,
  type TargetSalesSource,
} from "@open-base/core/commerce/target/lib/build-target-outlook"
import { CompareTargetSnapshotService } from "@open-base/core/commerce/target/domain/services/compare-target-snapshot.service"

type Props = Readonly<{ targetId: string }> & TargetSalesSource<WriteEffect>

/** 目標の今の見通しと、取った写しの見通しを今の実績と比べた結果を返す。保存はしない。 */
export class ReadTargetOutlook {
  constructor(
    c: Context,
    private readonly sources: Readonly<{
      targetRepository: TargetRepository
      targetProbabilityRepository: TargetProbabilityRepository
      targetSnapshotRepository: TargetSnapshotRepository
    }> = {
      targetRepository: new TargetRepository(c),
      targetProbabilityRepository: new TargetProbabilityRepository(c),
      targetSnapshotRepository: new TargetSnapshotRepository(c),
    },
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const built = await buildTargetOutlook({ ...props, ...this.sources }, props.targetId, "view")

    if (built instanceof ApplicationError) {
      return built
    }

    const snapshots = await this.sources.targetSnapshotRepository.forTarget(props.targetId)

    return {
      outlook: built.outlook,
      comparisons: snapshots.map((snapshot) =>
        new CompareTargetSnapshotService().compareTargetSnapshot(
          { id: snapshot.id, outlook: snapshot.outlook },
          built.outlook,
        ),
      ),
    }
  }
}
