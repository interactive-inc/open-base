import type { Context } from "@open-base/core/lib/database/execution-context"
import type { OpenAuditedReconciliations } from "@open-base/core/system/integration/interface/operations/open-audited-reconciliations"
import { ExternalAssertionEntity } from "@open-base/core/system/integration/domain/entities/external-assertion.entity"
import { ReconciliationRunEntity } from "@open-base/core/system/integration/domain/entities/reconciliation-run.entity"

type Deps = Readonly<{ reconciliations: OpenAuditedReconciliations }>

type Props = Readonly<{
  assertion: unknown
  reconciliation: unknown
}>

/** immutable external assertionとsemantic item差分を不可分に記録する。 */
export class ReconcileIntegrationExchange {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const assertion = ExternalAssertionEntity.create(props.assertion)

    if (assertion instanceof Error) {
      return assertion
    }

    const run = ReconciliationRunEntity.create(props.reconciliation)

    if (run instanceof Error) {
      return run
    }

    return this.deps.reconciliations.write(assertion, run)
  }
}
