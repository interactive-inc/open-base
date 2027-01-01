import type { Context } from "@open-base/core/lib/database/execution-context"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { ReconcileTargetAllocationService } from "@open-base/core/commerce/target/domain/services/reconcile-target-allocation.service"

type Props = Readonly<{ employeeId: string; companyId: string; allocations: readonly string[] }>

/** 指定した配分先のうち一つでも閲覧できないときは、総額も返さない。 */
export class ReadTargetAllocation {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    const ids = [props.companyId, ...props.allocations]

    const rows = await new TargetRepository(this.c).list(
      { ids, limit: ids.length, offset: 0, history: false },
      props.employeeId,
    )

    return new ReconcileTargetAllocationService().reconcile(
      props.companyId,
      props.allocations,
      rows,
    )
  }
}
