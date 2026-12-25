import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { CompanyProcedureStep } from "@open-base/core/company/procedure/domain/values/company-procedure-step.value"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"

export class StepAuthoritySubjectService {
  /**
   * 一つの段階で、判断する人の資格を誰に対して見て、誰を外すかを決める。業務が決めていなければ申請者に対して見る。
   * 申請者は必ず外し、前の段階で判断した人は、段階の設定が求めるときだけ外す。段階を開くときに候補を選ぶのと、
   * 判断するときに確かめ直すのに、同じ答えを使う。
   */
  resolve(props: {
    step: CompanyProcedureStep
    /** 退職して居なければ null。 */
    applicantId: EmployeeId | null
    authoritySubject: ProcedureAuthoritySubject | null
    priorDeciderIds: ReadonlyArray<EmployeeId>
  }): ProcedureAuthoritySubject {
    return {
      employeeId:
        props.authoritySubject === null ? props.applicantId : props.authoritySubject.employeeId,
      departmentCode: props.authoritySubject?.departmentCode ?? null,
      excludedEmployeeIds: new Set([
        ...(props.applicantId === null ? [] : [props.applicantId]),
        ...(props.authoritySubject?.excludedEmployeeIds ?? []),
        ...(props.step.exclude_prior_deciders ? props.priorDeciderIds : []),
      ]),
    }
  }
}
