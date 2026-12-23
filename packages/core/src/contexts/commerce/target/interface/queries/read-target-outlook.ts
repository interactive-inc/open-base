import { ApplicationError } from "@open-base/core/lib/errors"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"
import { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { TargetSalesAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-sales.adapter"
import { BuildTargetOutlook } from "@open-base/core/commerce/target/interface/queries/build-target-outlook"
import { CompareTargetSnapshotService } from "@open-base/core/commerce/target/domain/services/compare-target-snapshot.service"

type Props = Readonly<{
  targetId: string
  /** 読む人の従業員。 */
  employeeId: string
  asOf: string
  asOfDate: string
  timeZone: string
  /** 商談と受注を読む権限があるか。 */
  canReadSales: boolean
}>

/** 目標の今の見通しと、取った写しの見通しを今の実績と比べた結果を返す。保存はしない。 */
export class ReadTargetOutlook {
  constructor(
    c: Context,
    private readonly sources: Readonly<{
      targetRepository: TargetRepository
      targetProbabilityRepository: TargetProbabilityRepository
      targetSnapshotRepository: TargetSnapshotRepository
      targetSalesAdapter: TargetSalesAdapter
    }> = {
      targetRepository: new TargetRepository(c),
      targetProbabilityRepository: new TargetProbabilityRepository(c),
      targetSnapshotRepository: new TargetSnapshotRepository(c),
      targetSalesAdapter: new TargetSalesAdapter(c),
    },
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const built = await new BuildTargetOutlook(this.sources).execute({
      targetId: props.targetId,
      access: "view",
      employeeId: props.employeeId,
      asOf: props.asOf,
      asOfDate: props.asOfDate,
      timeZone: props.timeZone,
      canReadSales: props.canReadSales,
    })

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
