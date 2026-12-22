import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemOperationControlRecord } from "@open-base/core/system/audit/domain/values/operation-control.value"
import { SystemOperationControlRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-operation-control.repository"

type Props = Readonly<{ record: SystemOperationControlRecord }>

/** 操作の入口が当てた危険度と統制を、業務の保存と独立した文で追記する。失敗はErrorで返す。 */
export class AppendSystemOperationControl {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<Error | null> {
    return await new SystemOperationControlRepository(this.c).append(props.record)
  }
}
