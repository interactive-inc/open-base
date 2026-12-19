import type { WorkforceLifecycleSchedule } from "@/contexts/company/workforce/domain/definitions/workforce-schedule.definition"
import type { EmployeeId } from "@/contexts/company/kernel/domain/definitions/workforce-id.definition"

export type WorkforceLifecycleReadPort = {
  findByEmployeeId(employeeId: EmployeeId): Promise<WorkforceLifecycleReadPortResult>
}
export type WorkforceLifecycleReadPortResult =
  | Readonly<{ ok: true; schedule: WorkforceLifecycleSchedule | null }>
  | Readonly<{ ok: false; cause: unknown }>
