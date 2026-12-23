import {
  type WorkforceSnapshotReadPort,
  type OrganizationChangeSet,
} from "@open-base/core/company/organization/domain/values/organization-change.value"
import { type EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { type PersonnelActionProjection } from "@open-base/core/company/personnel/domain/services/project-personnel-action.service"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  CompanyOperationError,
  CompanyValidationError,
  CompanyConflictError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { workforceResponsibilityType } from "@open-base/core/company/workforce/lib/workforce-responsibility-type"
import { workforceSchedule } from "@open-base/core/company/workforce/lib/workforce-schedule"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadOrganizationWorkforceSnapshot } from "@open-base/core/company/organization/interface/queries/read-organization-workforce-snapshot"
import { ValidateOrganizationChange } from "@open-base/core/company/organization/interface/operations/validate-organization-change"

type Props = Readonly<{
  employeeId: EmployeeId
  actionId: string
  expectedRevision: number
  businessDate: string
  recordedAt: number
  actorAccountId: string
  reason: string
  evidenceReferences: OrganizationChangeSet["evidenceReferences"]
  projection: PersonnelActionProjection
}>

/** 人事発令を反映した後の組織が成り立つかを確かめる。 */
export class ValidatePersonnelOrganizationChangeAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  private canonicalOrganizationChange(props: Props): OrganizationChangeSet | CompanyOperationError {
    try {
      const operationId = restoreOpaqueWorkforceId("personnel_action", props.actionId)
      const recordedAt = props.recordedAt * 1_000
      const assignments: OrganizationChangeSet["assignments"][number][] = []
      const responsibilities: OrganizationChangeSet["responsibilities"][number][] = []

      for (const mutation of props.projection.mutations) {
        if (mutation.periodType === "assignment") {
          const period = mutation.after

          assignments.push({
            periodId: restoreOpaqueWorkforceId("period", period.periodId),
            revision: period.revision,
            employmentId: period.employmentPeriodId,
            employeeId: period.employeeId,
            organizationUnitId: period.organizationUnitId,
            assignmentType: period.assignmentType === "primary" ? "PRIMARY" : "CONCURRENT",
            positionTitle: period.positionTitle,
            managerEmployeeId: period.managerEmployeeId,
            startsOn: CalendarDateValue.restore(period.startsOn),
            endsOn: period.endsOn === null ? null : CalendarDateValue.restore(period.endsOn),
            isVoid: period.isVoid,
            recordedByActionId: operationId,
            recordedAt,
          })

          continue
        }

        if (mutation.periodType !== "responsibility") {
          continue
        }

        const period = mutation.after

        responsibilities.push({
          periodId: restoreOpaqueWorkforceId("period", period.periodId),
          revision: period.revision,
          employmentId: period.employmentId,
          employeeId: period.employeeId,
          organizationUnitId: period.organizationUnitId,
          responsibilityType: workforceResponsibilityType.parseWorkforceResponsibilityType(
            period.responsibilityType,
          ),
          startsOn: CalendarDateValue.restore(period.startsOn),
          endsOn: period.endsOn === null ? null : CalendarDateValue.restore(period.endsOn),
          isVoid: period.isVoid,
          recordedByActionId: operationId,
          recordedAt,
        })
      }

      return {
        operationId,
        expectedRevision: props.expectedRevision,
        asOf: CalendarDateValue.restore(props.businessDate),
        recordedAt,
        actorAccountId: props.actorAccountId,
        reason: props.reason,
        evidenceReferences: props.evidenceReferences,
        organizationUnits: [],
        unitPeriods: [],
        assignments,
        responsibilities,
      }
    } catch (cause) {
      return new CompanyValidationError(
        "組織変更を共通形式へ変換できません",
        "personnel_action_invalid",
        { cause },
      )
    }
  }

  async execute(props: Props): Promise<CompanyOperationError | null> {
    const change = this.canonicalOrganizationChange(props)

    if (change instanceof CompanyOperationError) {
      return change
    }

    const currentWorkforce = new ReadOrganizationWorkforceSnapshot(this.c)

    const workforce: WorkforceSnapshotReadPort = {
      async readAllSnapshot(asOf) {
        const current = await currentWorkforce.readAllSnapshot(asOf)

        if (!current.ok) {
          return current
        }

        const employeeId = props.employeeId

        const lifecycle = workforceSchedule
          .workforceScheduleFromLifecycle([props.projection.schedule])
          .find((schedule) => schedule.employeeId === employeeId)

        if (lifecycle === undefined) {
          return {
            ok: false as const,
            cause: new Error("prospective employee lifecycle was not projected"),
          }
        }

        if (!current.schedules.some((schedule) => schedule.employee.id === employeeId)) {
          return { ok: false, cause: new Error("employee workforce snapshot is missing") }
        }

        return {
          ok: true,
          schedules: current.schedules.map((schedule) =>
            schedule.employee.id === employeeId
              ? { ...schedule, employments: lifecycle.employments, statuses: lifecycle.statuses }
              : schedule,
          ),
        }
      },
    }

    const result = await new ValidateOrganizationChange(this.c).execute({
      change,
      sources: {
        organization: new ReadOrganizationUnits(this.c),
        workforce,
      },
    })

    if (result.kind === "valid") {
      return null
    }

    if (result.kind === "conflict") {
      return new CompanyConflictError("組織情報が更新されています", "personnel_action_stale")
    }

    if (result.kind === "operation_conflict") {
      return new CompanyConflictError("組織変更IDが再利用されています", "personnel_action_stale")
    }

    if (result.kind === "invalid") {
      return new CompanyConflictError(
        "人事発令後の組織状態が不正です",
        "personnel_action_invalid_transition",
        { cause: result.error },
      )
    }

    return new CompanyUnavailableError(
      "組織変更を安全に検証できません",
      "organization_change_unavailable",
      {
        cause: result.cause,
      },
    )
  }
}
