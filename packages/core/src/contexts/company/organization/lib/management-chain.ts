import { type WorkforceManagerRelation } from "@open-base/core/company/organization/domain/values/workforce-manager-relation.value"
import { type EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { workforcePeriod } from "@open-base/core/company/workforce/lib/workforce-period"
import { type CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { type WorkforceLifecycleSchedule } from "@open-base/core/company/workforce/lib/workforce-schedule"
import { type OrganizationalAuthorityProjection } from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import {
  type WorkforceStateProps,
  WorkforceStateValue,
} from "@open-base/core/company/workforce/domain/values/workforce-state.value"

/** 全ての上長関係を検査する。経路の列挙や再帰を使わず、分岐の多い組織も扱う。 */
function hasManagementCycle<Employee extends string>(
  managersByEmployee: ReadonlyMap<Employee, ReadonlyArray<Employee>>,
): boolean {
  const incoming = new Map<Employee, number>()
  for (const employeeId of managersByEmployee.keys()) {
    incoming.set(employeeId, incoming.get(employeeId) ?? 0)
    for (const manager of managersByEmployee.get(employeeId) ?? []) {
      incoming.set(manager, (incoming.get(manager) ?? 0) + 1)
    }
  }

  const pending = [...incoming.keys()].filter((employeeId) => incoming.get(employeeId) === 0)
  for (const employeeId of pending) {
    for (const manager of managersByEmployee.get(employeeId) ?? []) {
      const remaining = (incoming.get(manager) ?? 0) - 1
      incoming.set(manager, remaining)
      if (remaining === 0) {
        pending.push(manager)
      }
    }
  }

  return pending.length !== incoming.size
}

/** 上長関係を従業員ごとにまとめ、経路を列挙しない共通の検査で循環を判定する。 */
function workforceManagerRelationsHaveCycle(
  relations: ReadonlyArray<WorkforceManagerRelation>,
): boolean {
  const managersByEmployee = new Map<EmployeeId, EmployeeId[]>()
  for (const relation of relations) {
    const managers = managersByEmployee.get(relation.employeeId) ?? []
    managers.push(relation.managerEmployeeId)
    managersByEmployee.set(relation.employeeId, managers)
  }
  return hasManagementCycle(managersByEmployee)
}

function listActiveWorkforceManagerRelations(
  schedules: ReadonlyArray<WorkforceLifecycleSchedule>,
  date: CalendarDate,
): ReadonlyArray<WorkforceManagerRelation> {
  return schedules.flatMap((schedule) =>
    workforcePeriod
      .activeWorkforcePeriods(schedule.assignments)
      .flatMap((assignment) =>
        assignment.managerEmployeeId !== null && new HalfOpenPeriod(assignment).containsDate(date)
          ? [{ employeeId: assignment.employeeId, managerEmployeeId: assignment.managerEmployeeId }]
          : [],
      ),
  )
}

function isInWorkforceManagementChain(props: {
  states: ReadonlyMap<EmployeeId, WorkforceStateProps>
  managementRelations: OrganizationalAuthorityProjection["managementRelations"]
  actorEmployeeId: EmployeeId
  targetEmployeeId: EmployeeId
}): boolean {
  const target = props.states.get(props.targetEmployeeId)
  if (!WorkforceStateValue.isEligible(target)) {
    return false
  }

  const managersByEmployee = new Map<EmployeeId, EmployeeId[]>()
  for (const relation of props.managementRelations) {
    const managers = managersByEmployee.get(relation.employeeId)
    if (managers === undefined) {
      managersByEmployee.set(relation.employeeId, [relation.managerEmployeeId])
    } else {
      managers.push(relation.managerEmployeeId)
    }
  }
  const pending = [...(managersByEmployee.get(props.targetEmployeeId) ?? [])]
  const visited = new Set<EmployeeId>([props.targetEmployeeId])

  for (let index = 0; index < pending.length; index += 1) {
    const managerEmployeeId = pending[index]
    if (managerEmployeeId === undefined || visited.has(managerEmployeeId)) {
      continue
    }
    if (managerEmployeeId === props.actorEmployeeId) {
      return true
    }

    visited.add(managerEmployeeId)
    const manager = props.states.get(managerEmployeeId)
    if (!WorkforceStateValue.isEligible(manager)) {
      continue
    }
    pending.push(...(managersByEmployee.get(managerEmployeeId) ?? []))
  }

  return false
}

export const managementChain = Object.freeze({
  hasManagementCycle,
  workforceManagerRelationsHaveCycle,
  listActiveWorkforceManagerRelations,
  isInWorkforceManagementChain,
})
