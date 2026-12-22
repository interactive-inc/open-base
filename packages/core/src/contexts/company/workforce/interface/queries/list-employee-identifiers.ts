import type { Context } from "@open-base/core/lib/database/execution-context"
import { employees } from "@open-base/core/database/schema/company/workforce/employee"

/** 判断資格の照合に必要な候補の識別子だけを列挙する。 */
export class ListEmployeeIdentifiers {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute() {
    return this.c.var.database.select({ id: employees.id }).from(employees)
  }
}
