import {
  ResourceRevisionValue,
  type ResourceRevisionInput,
} from "@open-base/core/company/revision/domain/values/resource-revision.value"
import {
  EmployeeResourceAdoptionCorrectionValue,
  type EmployeeResourceAdoptionConfirmation,
} from "@open-base/core/company/workforce/domain/values/employee-resource-adoption-correction.value"
import { EmployeeResourceAdoptionEntity } from "@open-base/core/company/workforce/domain/entities/employee-resource-adoption.entity"
import type { EmployeeResourceAdoptionTerminationInput } from "@open-base/core/company/workforce/domain/values/employee-resource-adoption-termination.value"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { EmployeeResourceAdoptionSnapshotValue } from "@open-base/core/company/workforce/domain/values/employee-resource-adoption-snapshot.value"

export type EmployeeResourceAdoptionBatchInput = Readonly<{
  commandId: string
  expectedRevision: number
  observedOn: CalendarDate
  reason: string
  employees: ReadonlyArray<
    Readonly<{
      employeeId: string
      snapshotDigest: string
      corrections?: ReadonlyArray<ResourceRevisionInput>
      terminationBoundaryCorrection?: EmployeeResourceAdoptionTerminationInput
    }>
  >
}>
type Props = EmployeeResourceAdoptionBatchInput &
  Readonly<{ actorAccountId: string; recordedAt: number }>

/** 確認した従業員集合を固定し、全員に同じ履歴照合条件を適用する。 */
export class EmployeeResourceAdoptionBatchEntity {
  readonly commandId
  readonly expectedRevision
  readonly observedOn
  readonly reason
  readonly employees
  readonly actorAccountId
  readonly recordedAt

  private constructor(props: Props) {
    this.commandId = props.commandId
    this.expectedRevision = props.expectedRevision
    this.observedOn = props.observedOn
    this.reason = props.reason
    this.employees = props.employees
    this.actorAccountId = props.actorAccountId
    this.recordedAt = props.recordedAt
    Object.freeze(this)
  }

  static create(input: Props): EmployeeResourceAdoptionBatchEntity | CompanyValidationError {
    if (
      !/^\S{1,200}$/.test(input.commandId) ||
      !Number.isSafeInteger(input.expectedRevision) ||
      input.expectedRevision < 0 ||
      input.expectedRevision > Number.MAX_SAFE_INTEGER - 100 ||
      !CalendarDateValue.isValid(input.observedOn) ||
      !/^\S{1,255}$/.test(input.actorAccountId) ||
      !Number.isSafeInteger(input.recordedAt) ||
      input.recordedAt < 0 ||
      input.reason.trim() !== input.reason ||
      input.reason.length < 1 ||
      input.reason.length > 1500 ||
      input.employees.length < 1 ||
      input.employees.length > 250 ||
      new Set(input.employees.map((employee) => employee.employeeId)).size !==
        input.employees.length ||
      input.employees.some(
        (employee) =>
          !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(employee.employeeId) ||
          !/^[a-f0-9]{64}$/.test(employee.snapshotDigest) ||
          (employee.corrections !== undefined &&
            (employee.corrections.length < 1 || employee.corrections.length > 20)),
      )
    ) {
      return new CompanyValidationError(
        "一括接続の確認内容が不正です",
        "invalid_employee_resource_adoption_batch",
      )
    }

    const employees: EmployeeResourceAdoptionBatchInput["employees"][number][] = []

    for (const employee of input.employees.toSorted((a, b) =>
      a.employeeId.localeCompare(b.employeeId),
    )) {
      const confirmed = { employeeId: employee.employeeId, snapshotDigest: employee.snapshotDigest }

      if (employee.corrections === undefined) {
        if (employee.terminationBoundaryCorrection !== undefined) {
          return new CompanyValidationError(
            "終了境界の補正には確認した公開訂正版が必要です",
            "invalid_employee_resource_adoption_batch",
          )
        }

        employees.push(Object.freeze(confirmed))

        continue
      }

      const corrections: ResourceRevisionInput[] = []

      for (const resource of employee.corrections) {
        const correction = ResourceRevisionValue.create(resource)

        if (correction instanceof Error) {
          return new CompanyValidationError(
            "訂正内容が不正です",
            "invalid_employee_resource_adoption_batch",
          )
        }

        corrections.push(correction.toProps())
      }

      const termination =
        employee.terminationBoundaryCorrection === undefined
          ? {}
          : {
              terminationBoundaryCorrection: Object.freeze({
                ...employee.terminationBoundaryCorrection,
              }),
            }

      employees.push(
        Object.freeze({ ...confirmed, ...termination, corrections: Object.freeze(corrections) }),
      )
    }

    return new EmployeeResourceAdoptionBatchEntity(
      Object.freeze({
        ...input,
        employees: Object.freeze(employees),
      }),
    )
  }

  get revisionCount(): number {
    return Math.max(1, ...this.employees.map((employee) => employee.corrections?.length ?? 0))
  }

  confirm(
    snapshot: EmployeeResourceAdoptionSnapshotValue,
    commandId: string,
  ): EmployeeResourceAdoptionConfirmation | Error {
    const employee = this.employees.find((entry) => entry.employeeId === snapshot.value.employee.id)

    if (employee === undefined) {
      return new CompanyValidationError(
        "確認対象に含まれない従業員です",
        "invalid_employee_resource_adoption_batch",
      )
    }

    if (employee.corrections !== undefined) {
      const corrected = EmployeeResourceAdoptionCorrectionValue.create(snapshot, {
        context: {
          commandId,
          employeeId: employee.employeeId,
          snapshotDigest: employee.snapshotDigest,
          expectedRevision: this.expectedRevision,
          observedOn: this.observedOn,
          reason: this.reason,
          actorAccountId: this.actorAccountId,
          recordedAt: this.recordedAt,
        },
        corrections: employee.corrections,
        terminationBoundaryCorrection: employee.terminationBoundaryCorrection,
      })

      if (corrected instanceof Error) {
        return corrected
      }

      return corrected
    }

    const command = EmployeeResourceAdoptionEntity.create({
      commandId,
      ...employee,
      expectedRevision: this.expectedRevision,
      observedOn: this.observedOn,
      reason: this.reason,
      actorAccountId: this.actorAccountId,
      recordedAt: this.recordedAt,
      reuseExistingHistory: true,
      resources: snapshot.value.publicResources.map((resource) => ({
        organizationId: resource.organizationId,
        type: resource.type,
        id: resource.id,
        revision: resource.revision,
        state: resource.state,
        effectiveFrom: CalendarDateValue.restore(resource.effectiveFrom),
        effectiveTo:
          resource.effectiveTo === null ? null : CalendarDateValue.restore(resource.effectiveTo),
        attributes: resource.attributes,
      })),
    })

    if (command instanceof Error) {
      return command
    }

    const error = command.validate(snapshot)

    if (error !== null) {
      return error
    }

    return {
      command,
      termination: null,
      corrections: [],
      heads: snapshot.value.publicHeads.map((resource) => ({
        ...resource,
        effectiveFrom: CalendarDateValue.restore(resource.effectiveFrom),
        effectiveTo:
          resource.effectiveTo === null ? null : CalendarDateValue.restore(resource.effectiveTo),
      })),
    }
  }
}
