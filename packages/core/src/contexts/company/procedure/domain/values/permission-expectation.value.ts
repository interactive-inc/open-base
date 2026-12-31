/** 保存できる権限の期待値。判定する側の資格や現在の名簿を含めない。 */
export type PermissionExpectation =
  | Readonly<{ kind: "unit_private"; unit_id: string; expected: boolean }>
  | Readonly<{
      kind: "unit_permission"
      unit_id: string
      position?: string
      permission: string
      expected: boolean
      include_descendants: boolean
    }>
  | Readonly<{ kind: "approval_bypass"; expected: boolean }>
  | Readonly<{
      kind: "manager_count"
      unit_id: string
      position: string
      role_id: string
      minimum: number
    }>
  | Readonly<{
      kind: "grant"
      unit_id: string
      position: string
      role_id: string
      target_unit_id: string
      include_descendants: boolean
      expected: "forbidden" | "approval_required" | "immediate"
    }>
