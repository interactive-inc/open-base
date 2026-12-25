import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"

type Props = Readonly<{
  /** まだ従業員でない人の入社では null。 */
  targetEmployeeId: EmployeeId | null
  targetDepartmentCode: string | null
  requestedByEmployeeId: EmployeeId
}>

/**
 * 人事変更の申請で、判断する人の資格を誰に対して見るか。申請者でなく対象者と行き先の部署に対して見て、申請者と対象者を
 * 判断から外す。申請、判断、発令で同じ人に対して見るために、ここだけで決める。
 */
export class ResolvePersonnelActionAuthoritySubjectService {
  resolve(props: Props): ProcedureAuthoritySubject {
    return {
      employeeId: props.targetEmployeeId,
      departmentCode: props.targetDepartmentCode,
      excludedEmployeeIds: new Set(
        props.targetEmployeeId === null
          ? [props.requestedByEmployeeId]
          : [props.requestedByEmployeeId, props.targetEmployeeId],
      ),
    }
  }
}
