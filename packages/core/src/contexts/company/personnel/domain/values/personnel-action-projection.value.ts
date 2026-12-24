import type { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import type { LifecycleVersionMutation } from "@open-base/core/company/personnel/domain/values/lifecycle-version-mutation.value"
import type { PersonnelActionSummaryValue } from "@open-base/core/company/personnel/domain/values/personnel-action-summary.value"

/** 人事発令を今の履歴に当てた結果。足す版の並びと、当てた後の履歴を持つ。 */
export type PersonnelActionProjection = {
  newEmploymentType: EmploymentTypeValue["type"] | null
  schedule: LifecycleSchedule
  mutations: ReadonlyArray<LifecycleVersionMutation>
  /** 訂正で元の発令を戻す版の数。mutations の先頭に並ぶ。 */
  restorationMutationCount: number
  summary: PersonnelActionSummaryValue["detail"]
  affectsOrganization: boolean
}
