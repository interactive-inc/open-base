import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

/** 会社の資格を誰に対して見るか。申請者でない人の上長や部署の責任者が判断する申請で、業務が決めて渡す。 */
export type ProcedureAuthoritySubject = Readonly<{
  /** 上長と部署の責任者を引く相手。まだ従業員でない人の申請では null。 */
  employeeId: EmployeeId | null
  /** 条件が対象の部署の責任者のときに見る部署。 */
  departmentCode: string | null
  /** 判断から外す人。申請者は、入れなくても必ず外す。 */
  excludedEmployeeIds: ReadonlySet<EmployeeId>
}>
