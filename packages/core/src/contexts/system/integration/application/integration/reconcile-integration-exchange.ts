import type { Context } from "@open-base/core/lib/database/execution-context"
import { ExternalAssertionEntity } from "@open-base/core/system/integration/domain/entities/external-assertion.entity"
import { ReconciliationRunEntity } from "@open-base/core/system/integration/domain/entities/reconciliation-run.entity"

type SystemReconciliationWriteResult =
  | Readonly<{
      kind: "written"
      run: ReconciliationRunEntity
    }>
  | Readonly<{
      kind: "conflict"
    }>
  | Readonly<{
      kind: "unavailable"
      cause: unknown
    }>

type Deps = Readonly<{
  write: (
    assertion: ExternalAssertionEntity,
    run: ReconciliationRunEntity,
  ) => Promise<SystemReconciliationWriteResult>
}>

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

  async execute(props: Props): Promise<SystemReconciliationWriteResult | Error> {
    const assertion = ExternalAssertionEntity.create(props.assertion)

    if (assertion instanceof Error) {
      return assertion
    }

    const run = ReconciliationRunEntity.create(props.reconciliation)

    if (run instanceof Error) {
      return run
    }

    return this.deps.write(assertion, run)
  }
}
