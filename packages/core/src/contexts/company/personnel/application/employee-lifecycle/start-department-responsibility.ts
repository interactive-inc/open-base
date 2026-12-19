import type { CompanyContext } from "@/contexts/company/workforce/configuration/company-context"
import type { DirectPersonnelActionCommand } from "@/contexts/company/personnel/domain/definitions/direct-personnel-action-command.definition"
import type { PersonnelActionInput } from "@/contexts/company/personnel/domain/definitions/lifecycle-types.definition"
import { DirectPersonnelActionAdapter } from "@/contexts/company/personnel/infrastructure/adapters/employee-lifecycle/direct-personnel-action.adapter"

type Context = CompanyContext

type Command = Omit<DirectPersonnelActionCommand, "input"> &
  Readonly<{
    input: Extract<PersonnelActionInput, { kind: "department_responsibility_started" }>
  }>

/** 従業員の部門責任者任用を開始する。 */
export class StartDepartmentResponsibility {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(command: Command) {
    return await new DirectPersonnelActionAdapter(this.c).apply(command)
  }
}
