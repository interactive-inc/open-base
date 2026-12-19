import { EmployeeLifecycleAdapter } from "@open-base/core/company/organization/infrastructure/adapters/employee-lifecycle/employee-lifecycle.adapter"

export type EmployeeLifecyclePort = Pick<
  EmployeeLifecycleAdapter,
  "loadRevisions" | "loadReferences" | "loadSchedule" | "loadOrganizationSchedules"
>

export function openEmployeeLifecycle(
  ...args: ConstructorParameters<typeof EmployeeLifecycleAdapter>
): EmployeeLifecyclePort {
  const target = new EmployeeLifecycleAdapter(...args)
  return Object.freeze({
    loadRevisions: target.loadRevisions.bind(target),
    loadReferences: target.loadReferences.bind(target),
    loadSchedule: target.loadSchedule.bind(target),
    loadOrganizationSchedules: target.loadOrganizationSchedules.bind(target),
  })
}
