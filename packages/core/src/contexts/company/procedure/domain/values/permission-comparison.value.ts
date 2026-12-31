import type { PermissionCheckResult } from "@open-base/core/company/procedure/domain/values/permission-check-result.value"

/** 現状と提案を同じ台帳の日付、同じ検査の版で比較する。 */
export type PermissionComparison = Readonly<{
  id: string
  revision: number
  current: PermissionCheckResult
  proposed?: PermissionCheckResult
  projected_on: string | null
}>
