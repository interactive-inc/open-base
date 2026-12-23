import type { LifecycleVersionMutation } from "@open-base/core/company/personnel/domain/values/lifecycle-version-mutation.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { employmentChanges } from "@open-base/core/database/statements/company/employment/employment-changes"
import { lifecycleChanges } from "@open-base/core/database/statements/company/employment/lifecycle-changes"
import { assignmentChanges } from "@open-base/core/database/statements/company/organization"
import { WorkforceResponsibilityTypeValue } from "@open-base/core/company/workforce/domain/values/workforce-responsibility-type.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { PersonnelActionProjection } from "@open-base/core/company/personnel/domain/values/personnel-action-projection.value"

type Props = Readonly<{
  mutation: LifecycleVersionMutation
  businessDate: string
  newEmploymentType: PersonnelActionProjection["newEmploymentType"]
  publicAssignmentPeriodIds: ReadonlySet<string>
  projectedEmploymentIds: ReadonlySet<string>
  /** 訂正で元の発令を戻している段階か。 */
  restoring: boolean
}>

/** 発令が足す一つの版を、期間の表と、公開履歴へ未接続の雇用の表に書く文。 */
export class PersonnelPeriodStatementsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(props: Props): ReadonlyArray<D1PreparedStatement> {
    switch (props.mutation.periodType) {
      case "employment": {
        // 公開した雇用は投影が期間と雇用の表を書く。公開履歴へ未接続の雇用だけをここで書く。
        if (props.projectedEmploymentIds.has(props.mutation.after.employmentId)) {
          // 訂正は元の発令を戻してから置き換える。戻す段階で子の期間を開き直せるよう、雇用の表だけを
          // 一時的に戻す。期間の版と最終の値は、batch の最後に投影が書く。
          if (!props.restoring || props.mutation.before === null) {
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

        return [
          toD1Statement(
            this.c.env.DB,
            employmentChanges.appendEmploymentPeriod({
              periodId: props.mutation.after.periodId,
              revision: props.mutation.after.revision,
              employeeId: props.mutation.after.employeeId,
              startsOn: props.mutation.after.startsOn,
              endsOn: props.mutation.after.endsOn,
              isVoid: props.mutation.after.isVoid ? 1 : 0,
              recordedByActionId: props.mutation.after.recordedByActionId,
              recordedAt: props.mutation.after.recordedAt,
            }),
          ),
          ...(props.mutation.before === null
            ? [
                toD1Statement(
                  this.c.env.DB,
                  employmentChanges.registerEmployment({
                    employmentId: props.mutation.after.employmentId,
                    employeeId: props.mutation.after.employeeId,
                    startsOn: props.mutation.after.startsOn,
                    endsOn: props.mutation.after.endsOn,
                    isVoid: props.mutation.after.isVoid ? 1 : 0,
                    recordedAt: props.mutation.after.recordedAt * 1_000,
                    employmentType: props.newEmploymentType,
                  }),
                ),
              ]
            : []),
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
        if (props.projectedEmploymentIds.has(props.mutation.after.employmentPeriodId)) {
          return []
        }

        return [
          toD1Statement(
            this.c.env.DB,
            lifecycleChanges.appendEmployeeStatus({
              periodId: props.mutation.after.periodId,
              revision: props.mutation.after.revision,
              employmentPeriodId: props.mutation.after.employmentPeriodId,
              employeeId: props.mutation.after.employeeId,
              status: props.mutation.after.status,
              startsOn: props.mutation.after.startsOn,
              endsOn: props.mutation.after.endsOn,
              isVoid: props.mutation.after.isVoid ? 1 : 0,
              recordedByActionId: props.mutation.after.recordedByActionId,
              recordedAt: props.mutation.after.recordedAt,
            }),
          ),
          toD1Statement(
            this.c.env.DB,
            employmentChanges.changeEmploymentStatus({
              employmentId: props.mutation.after.employmentPeriodId,
              status: props.mutation.after.status === "active" ? "ACTIVE" : "ON_LEAVE",
              updatedAt: props.mutation.after.recordedAt * 1_000,
              isVoid: props.mutation.after.isVoid ? 1 : 0,
              startsOn: props.mutation.after.startsOn,
              businessDate: props.businessDate,
              endsOn: props.mutation.after.endsOn,
            }),
          ),
        ]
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
              managerEmployeeId: props.publicAssignmentPeriodIds.has(props.mutation.after.periodId)
                ? null
                : props.mutation.after.managerEmployeeId,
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
