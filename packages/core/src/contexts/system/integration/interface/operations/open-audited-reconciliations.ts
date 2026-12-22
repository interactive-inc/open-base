import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemReconciliationRepository } from "@open-base/core/system/integration/infrastructure/repositories/integration/system-reconciliation.repository"
import type { ExternalAssertionEntity } from "@open-base/core/system/integration/domain/entities/external-assertion.entity"
import type { ReconciliationRunEntity } from "@open-base/core/system/integration/domain/entities/reconciliation-run.entity"

/** 外部の事実と照合の結果を、入口が作った監査の文と同じバッチで保存する。 */
export class OpenAuditedReconciliations {
  constructor(
    private readonly c: Context,
    private readonly auditStatements: ReadonlyArray<D1PreparedStatement>,
  ) {
    Object.freeze(this)
  }

  write(assertion: ExternalAssertionEntity, run: ReconciliationRunEntity) {
    return new SystemReconciliationRepository(this.c).write(assertion, run, this.auditStatements)
  }
}
