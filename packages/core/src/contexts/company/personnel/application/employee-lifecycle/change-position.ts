import type { CompanyContext } from "@/contexts/company/workforce/configuration/company-context"
import type { DirectPersonnelActionCommand } from "@/contexts/company/personnel/domain/definitions/direct-personnel-action-command.definition"
import type { PersonnelActionInput } from "@/contexts/company/personnel/domain/definitions/lifecycle-types.definition"
import { DirectPersonnelActionAdapter } from "@/contexts/company/personnel/infrastructure/adapters/employee-lifecycle/direct-personnel-action.adapter"

type Context = CompanyContext

type Command = Omit<DirectPersonnelActionCommand, "input"> &
  Readonly<{ input: Extract<PersonnelActionInput, { kind: "position_changed" }> }>

/** 従業員の役職を変更する。 */
export class ChangePosition {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(command: Command) {
    return await new DirectPersonnelActionAdapter(this.c).apply(command)
  }
}
