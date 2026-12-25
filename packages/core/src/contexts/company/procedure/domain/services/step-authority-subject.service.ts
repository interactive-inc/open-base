import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"

export class StepAuthoritySubjectService {
  /**
   * 判断する人の資格を誰に対して見て、誰を外すかを決める。業務が決めていなければ申請者に対して見て、申請者は必ず外す。
   * 段階を開くときに候補を選ぶのと、判断するときに確かめ直すのに、同じ答えを使う。
   */
  resolve(props: {
    /** 退職して居なければ null。 */
    applicantId: EmployeeId | null
    authoritySubject: ProcedureAuthoritySubject | null
  }): ProcedureAuthoritySubject {
    return {
      employeeId:
        props.authoritySubject === null ? props.applicantId : props.authoritySubject.employeeId,
      departmentCode: props.authoritySubject?.departmentCode ?? null,
      excludedEmployeeIds: new Set([
        ...(props.applicantId === null ? [] : [props.applicantId]),
        ...(props.authoritySubject?.excludedEmployeeIds ?? []),
      ]),
    }
  }
}
