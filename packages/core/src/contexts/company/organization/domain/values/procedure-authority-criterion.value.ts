/** 手続きが判断する人を選ぶ条件。従業員と組織の単位は、画面と同じコードで指す。 */
export type ProcedureAuthorityCriterion =
  | Readonly<{ kind: "employee"; employeeCode: string }>
  | Readonly<{ kind: "direct_manager" }>
  | Readonly<{ kind: "department_manager" }>
  | Readonly<{ kind: "target_department_manager" }>
  | Readonly<{
      kind: "responsibility"
      responsibilityType: string
      organizationUnitCode: string | null
    }>
  | Readonly<{ kind: "management_chain" }>
