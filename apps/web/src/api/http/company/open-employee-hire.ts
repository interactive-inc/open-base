import type { Context } from "@open-base/core/lib/database/execution-context"
import { HireEmployee } from "@open-base/core/company/personnel/application/hire-employee"
import { EmployeeRegistrationAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-registration.adapter"
import { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import { FindCompletedEmployeeRegistrationAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/find-completed-employee-registration.adapter"

/** 従業員の登録を組み立てる。発令の営業日、版、記録日時は、この要求の一つの時刻に揃える。 */
export function openEmployeeHire(c: Context, now: Date): HireEmployee {
  const execution = {
    env: { ...c.env, NOW: now.toISOString() },
    var: { ...c.var, now: () => now },
  }

  return new HireEmployee(c, {
    completedRegistration: new FindCompletedEmployeeRegistrationAdapter(c),
    completion: new PersonnelActionCompletionAdapter(execution),
    persistence: new PersonnelActionPersistenceAdapter(execution),
    registration: new EmployeeRegistrationAdapter(c),
  })
}
