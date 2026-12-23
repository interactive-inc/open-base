import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplyDirectPersonnelAction } from "@open-base/core/company/personnel/application/apply-direct-personnel-action"
import { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action.adapter"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"

/** 直接発令の保存と確認を組み立てる。 */
export function createDirectPersonnelAction(c: Context): ApplyDirectPersonnelAction {
  return new ApplyDirectPersonnelAction(c, {
    actions: new PersonnelActionAdapter(c),
    completion: new PersonnelActionCompletionAdapter(c),
    persistence: new PersonnelActionPersistenceAdapter(c),
  })
}
