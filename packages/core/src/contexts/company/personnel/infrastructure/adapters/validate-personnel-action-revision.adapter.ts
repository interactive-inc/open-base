import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type ApplicationError,
  ConflictError,
  UnexpectedError,
  ValidationError,
} from "@open-base/core/lib/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { ReadOrganizationLifecycleRevision } from "@open-base/core/company/organization/interface/queries/read-organization-lifecycle-revision"
import { ReadEmployeeLifecycleState } from "@open-base/core/company/personnel/interface/queries/read-employee-lifecycle-state"

type Props = Readonly<{
  /** 入社の申請では null。 */
  targetId: EmployeeId | null
  employeeRevision: number
  organizationRevision: number | null
}>

/** 申請者が確認した従業員と組織の版が、現在の版と一致するかを確かめる。 */
export class ValidatePersonnelActionRevisionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<true | ApplicationError> {
    if (!Number.isInteger(props.employeeRevision) || props.employeeRevision < 0) {
      return new ValidationError("人事revisionが不正です", "personnel_action_invalid_revision")
    }

    const current =
      props.targetId === null
        ? await this.readProspectiveRevision()
        : await this.readEmployeeRevision(props.targetId)

    if (current instanceof UnexpectedError) {
      return current
    }

    return props.employeeRevision === current.employeeRevision &&
      (props.organizationRevision === null ||
        props.organizationRevision === current.organizationRevision)
      ? true
      : new ConflictError("人事情報が更新されています", "personnel_action_stale")
  }

  private async readProspectiveRevision() {
    const revision = await new ReadOrganizationLifecycleRevision(this.c).execute()

    if (revision instanceof Error) {
      return new UnexpectedError("人事情報を確認できません", { cause: revision })
    }

    return { employeeRevision: 0, organizationRevision: revision }
  }

  private async readEmployeeRevision(employeeId: EmployeeId) {
    const state = await new ReadEmployeeLifecycleState(this.c).execute({ employeeId })

    if (state instanceof CompanyOperationError) {
      return new UnexpectedError("従業員の人事状態を取得できません", { cause: state })
    }

    return {
      employeeRevision: state.employeeRevision,
      organizationRevision: state.organizationRevision,
    }
  }
}
