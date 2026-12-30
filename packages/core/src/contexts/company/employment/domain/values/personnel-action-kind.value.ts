import type { EmployeeLifecycleHistoryValue } from "@open-base/core/company/employment/domain/values/employee-lifecycle-history.value"

/** 人事の発令の種類。`initial_state` は記録を始めた時点の状態、`employment_revised` は公開の雇用の改訂を写した記録。 */
export type PersonnelActionKind = (typeof EmployeeLifecycleHistoryValue.kinds)[number]
