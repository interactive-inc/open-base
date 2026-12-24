import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import type { ConfirmedPersonnelAction } from "@open-base/core/company/personnel/domain/values/confirmed-personnel-action.value"
import type { PersonnelActionRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-record.value"
import type { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import type { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  completion: PersonnelActionCompletionAdapter
  persistence: PersonnelActionPersistenceAdapter
}>

type Props = Readonly<{
  /** `PrepareDirectPersonnelAction` が確かめた発令。 */
  confirmed: ConfirmedPersonnelAction
}>

/** 確かめた直接の人事発令を確定する。確かめた後に人事情報か権限が変わっていれば、何も残さずに断る。 */
export class ApplyDirectPersonnelAction {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<PersonnelActionRecord | CompanyOperationError> {
    const written = await this.deps.persistence.write(props.confirmed)

    return written instanceof CompanyOperationError
      ? this.deps.completion.explainRejection({
          employeeId: props.confirmed.command.employeeId,
          expectedEmployeeRevision: props.confirmed.command.expectedEmployeeRevision,
          rejection: written,
        })
      : written
  }
}
