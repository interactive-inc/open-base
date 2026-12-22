import type { WorkforceLifecycleSchedule } from "@open-base/core/company/workforce/lib/workforce-schedule"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export type WorkforceLifecycleReadPort = {
  findByEmployeeId(employeeId: EmployeeId): Promise<WorkforceLifecycleReadPortResult>
}
export type WorkforceLifecycleReadPortResult =
  | Readonly<{ ok: true; schedule: WorkforceLifecycleSchedule | null }>
  | Readonly<{ ok: false; cause: unknown }>
