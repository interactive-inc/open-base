import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import type { DirectPersonnelActionCommand } from "@open-base/core/company/personnel/domain/values/direct-personnel-action-command.value"
import type { PersonnelActionProjection } from "@open-base/core/company/personnel/domain/values/personnel-action-projection.value"
import type { PersonnelActionRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-record.value"

/** 検証を終えて保存を待つ人事発令。発令の行を書く処理と、公開した雇用、所属、上長の履歴を進める処理が同じ内容を読む。 */
export type ConfirmedPersonnelAction = {
  command: DirectPersonnelActionCommand
  action: PersonnelActionRecord
  projection: PersonnelActionProjection
  scheduleBefore: LifecycleSchedule
  businessDate: string
  employeeCodes: ReadonlyMap<EmployeeId, string>
  revisions: { employeeRevision: number; organizationRevision: number }
  prospectiveEmployee?: { code: string; name: string; email?: string | null; accountId?: string }
}
