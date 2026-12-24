import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplyDirectPersonnelAction } from "@open-base/core/company/personnel/application/apply-direct-personnel-action"
import { PrepareDirectPersonnelAction } from "@open-base/core/company/personnel/application/prepare-direct-personnel-action"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action.adapter"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"

/** 直接の発令を、間に承認を挟まない入口と同じ順に、確かめてから確定する。 */
export function createDirectPersonnelAction(c: Context) {
  const completion = new PersonnelActionCompletionAdapter(c)
  const prepare = new PrepareDirectPersonnelAction(c, {
    actions: new PersonnelActionAdapter(c),
    completion,
  })
  const apply = new ApplyDirectPersonnelAction(c, {
    completion,
    persistence: new PersonnelActionPersistenceAdapter(c),
  })
  return {
    execute: async (props: Parameters<PrepareDirectPersonnelAction["execute"]>[0]) => {
      const prepared = await prepare.execute(props)
      if (prepared instanceof CompanyOperationError) {
        return prepared
      }
      if (prepared.replayed) {
        return { action: prepared.action, replayed: true }
      }
      const action = await apply.execute({ confirmed: prepared.confirmed })
      return action instanceof CompanyOperationError ? action : { action, replayed: false }
    },
  }
}
