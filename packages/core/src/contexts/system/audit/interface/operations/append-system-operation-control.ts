import type { SystemOperationControlRecord } from "@open-base/core/system/audit/domain/definitions/operation-control.definition"
import { SystemOperationControlRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-operation-control.repository"

/** 操作の入口が当てた危険度と統制を、業務の保存と独立した文で追記する。失敗はErrorで返す。 */
export async function appendSystemOperationControl(
  input: Readonly<{ database: D1Database; record: SystemOperationControlRecord }>,
): Promise<Error | null> {
  return await new SystemOperationControlRepository({ env: { DB: input.database } }).append(
    input.record,
  )
}
