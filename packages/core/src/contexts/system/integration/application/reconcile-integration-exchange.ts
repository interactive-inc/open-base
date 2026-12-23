import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemReconciliationRepository } from "@open-base/core/system/integration/infrastructure/repositories/system-reconciliation.repository"
import type { IntegrationAuditEffect } from "@open-base/core/system/integration/lib/integration-audit-effect"
import { ExternalAssertionEntity } from "@open-base/core/system/integration/domain/entities/external-assertion.entity"
import { ReconciliationRunEntity } from "@open-base/core/system/integration/domain/entities/reconciliation-run.entity"

type Deps = Readonly<{ reconciliations: SystemReconciliationRepository }>

type Props = Readonly<{
  assertion: unknown
  reconciliation: unknown
  /** 記録と同じバッチで保存する監査。 */
  auditStatements: ReadonlyArray<IntegrationAuditEffect>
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

    return this.deps.reconciliations.write(assertion, run, props.auditStatements)
  }
}
