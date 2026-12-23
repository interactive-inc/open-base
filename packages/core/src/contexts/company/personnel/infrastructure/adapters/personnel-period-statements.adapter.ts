import type { LifecycleVersionMutation } from "@open-base/core/company/personnel/domain/values/lifecycle-version-mutation.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { employmentChanges } from "@open-base/core/database/statements/company/employment/employment-changes"
import { assignmentChanges } from "@open-base/core/database/statements/company/organization"
import { WorkforceResponsibilityTypeValue } from "@open-base/core/company/workforce/domain/values/workforce-responsibility-type.value"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{
  mutation: LifecycleVersionMutation
}>

/** 発令が足す所属と責務の版を期間の表に書く文。雇用と在籍状態は公開した雇用からの投影が書く。 */
export class PersonnelPeriodStatementsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(props: Props): ReadonlyArray<D1PreparedStatement> {
    switch (props.mutation.periodType) {
      case "employment": {
        // 期間の版は、公開した雇用からの投影が書く。訂正は元の発令を戻してから置き換えるので、子の期間を
        // 開き直せるよう、既存の雇用の終わりだけを発令の順に動かす。
        if (props.mutation.before === null) {
          return []
        }

        return [
          toD1Statement(
            this.c.env.DB,
            employmentChanges.endEmployment({
              employmentId: props.mutation.after.employmentId,
              endsOn: props.mutation.after.endsOn,
              isVoid: props.mutation.after.isVoid ? 1 : 0,
              updatedAt: props.mutation.after.recordedAt * 1_000,
            }),
          ),
        ]
      }
      case "status": {
        return []
      }
      case "assignment": {
        return [
          toD1Statement(
            this.c.env.DB,
            assignmentChanges.appendAssignmentPeriod({
              periodId: props.mutation.after.periodId,
              revision: props.mutation.after.revision,
              employmentId: props.mutation.after.employmentPeriodId,
              employeeId: props.mutation.after.employeeId,
              organizationUnitId: props.mutation.after.organizationUnitId,
              assignmentType:
                props.mutation.after.assignmentType === "primary" ? "PRIMARY" : "CONCURRENT",
              positionTitle: props.mutation.after.positionTitle,
              managerEmployeeId: null,
              startsOn: props.mutation.after.startsOn,
              endsOn: props.mutation.after.endsOn,
              isVoid: props.mutation.after.isVoid ? 1 : 0,
              recordedByActionId: props.mutation.after.recordedByActionId,
              recordedAt: props.mutation.after.recordedAt * 1_000,
            }),
          ),
        ]
      }
      case "responsibility": {
        return [
          toD1Statement(
            this.c.env.DB,
            assignmentChanges.appendResponsibilityPeriod({
              periodId: props.mutation.after.periodId,
              revision: props.mutation.after.revision,
              employmentId: props.mutation.after.employmentId,
              employeeId: props.mutation.after.employeeId,
              organizationUnitId: props.mutation.after.organizationUnitId,
              startsOn: props.mutation.after.startsOn,
              endsOn: props.mutation.after.endsOn,
              isVoid: props.mutation.after.isVoid ? 1 : 0,
              recordedByActionId: props.mutation.after.recordedByActionId,
              recordedAt: props.mutation.after.recordedAt * 1_000,
              responsibilityType: WorkforceResponsibilityTypeValue.fromPersonnelAction(
                props.mutation.after.responsibilityType,
              ).type,
            }),
          ),
        ]
      }
    }
  }
}
