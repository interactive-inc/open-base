import { ResolvePersonnelActionAuthoritySubjectService } from "@open-base/core/company/personnel/domain/services/resolve-personnel-action-authority-subject.service"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"
import { personnelActionRequests } from "@open-base/core/database/schema/company/personnel/employee-lifecycle"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnavailableError } from "@open-base/core/lib/errors"
import { eq } from "drizzle-orm"

type Props = Readonly<{ applicationId: number }>

/** 申請の番号から、判断する人の資格を誰に対して見るかを読む。人事変更の申請でなければ null。 */
export class ReadPersonnelActionAuthoritySubject {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ProcedureAuthoritySubject | null | UnavailableError> {
    try {
      const request = await this.c.var.database
        .select({
          targetEmployeeId: personnelActionRequests.targetEmployeeId,
          targetDepartmentCode: personnelActionRequests.targetDepartmentCode,
          requestedByEmployeeId: personnelActionRequests.requestedByEmployeeId,
        })
        .from(personnelActionRequests)
        .where(eq(personnelActionRequests.applicationId, props.applicationId))
        .get()

      return request === undefined
        ? null
        : new ResolvePersonnelActionAuthoritySubjectService().resolve(request)
    } catch (cause) {
      return new UnavailableError("personnel_action_request_unavailable", undefined, { cause })
    }
  }
}
