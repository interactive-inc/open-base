import type { Context } from "@open-base/core/lib/database/execution-context"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/personnel-action-persistence.adapter"

/** 発令の保存に、入口が確かめた権限の再検査を結び付ける。 */
export class OpenAuthorizedPersonnelActions {
  constructor(
    private readonly c: Context,
    private readonly authorizationAssertions: ReadonlyArray<D1PreparedStatement>,
  ) {
    Object.freeze(this)
  }

  write(props: Parameters<PersonnelActionPersistenceAdapter["write"]>[0]) {
    return new PersonnelActionPersistenceAdapter(this.c).write(props, this.authorizationAssertions)
  }
}
