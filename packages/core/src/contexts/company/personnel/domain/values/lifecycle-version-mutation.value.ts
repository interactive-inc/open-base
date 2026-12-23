import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"

/** 発令が一つの期間に足した版。訂正で戻せるように、足す前の版と並べて持つ。 */
export type LifecycleVersionMutation =
  | {
      periodType: "employment"
      before: LifecycleSchedule["employments"][number] | null
      after: LifecycleSchedule["employments"][number]
    }
  | {
      periodType: "status"
      before: LifecycleSchedule["statuses"][number] | null
      after: LifecycleSchedule["statuses"][number]
    }
  | {
      periodType: "assignment"
      before: LifecycleSchedule["assignments"][number] | null
      after: LifecycleSchedule["assignments"][number]
    }
  | {
      periodType: "responsibility"
      before: LifecycleSchedule["responsibilities"][number] | null
      after: LifecycleSchedule["responsibilities"][number]
    }
