import type { Context } from "@open-base/core/lib/database/execution-context"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { StepAuthoritySubjectService } from "@open-base/core/company/procedure/domain/services/step-authority-subject.service"
import { RevalidateCompanyProcedureAuthority } from "@open-base/core/company/procedure/interface/queries/revalidate-company-procedure-authority"

type Props = Readonly<
  Omit<Parameters<RevalidateCompanyProcedureAuthority["execute"]>[0], "authoritySubject"> & {
    applicantId: EmployeeId
    /** 前の段階で判断した人。段階の設定が求めるときだけ外す。 */
    priorDeciderIds: ReadonlyArray<EmployeeId>
  }
>

/** 申請者に対して資格を見る段階で、その人が今も判断できるかを確かめる。誰を外すかは、会社の手続きが決める。 */
export class RevalidateApplicantStepAuthority {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  execute(props: Props) {
    return new RevalidateCompanyProcedureAuthority(this.c).execute({
      step: props.step,
      task: props.task,
      payload: props.payload,
      representedAccountId: props.representedAccountId,
      authoritySubject: new StepAuthoritySubjectService().resolve({
        step: props.step,
        applicantId: props.applicantId,
        authoritySubject: null,
        priorDeciderIds: props.priorDeciderIds,
      }),
      decidedAt: props.decidedAt,
    })
  }
}
