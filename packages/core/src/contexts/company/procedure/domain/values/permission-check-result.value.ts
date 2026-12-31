/** 検査した集計だけを残す。アカウント名や所属の一覧を返さない。 */
export type PermissionCheckResult = Readonly<{
  status: "matched" | "mismatch" | "unverified" | "inactive"
  reason: string
  checked: number
  mismatched: number
  unverified: number
  actual:
    | boolean
    | number
    | Readonly<Record<"forbidden" | "approval_required" | "immediate", number>>
    | null
}>
