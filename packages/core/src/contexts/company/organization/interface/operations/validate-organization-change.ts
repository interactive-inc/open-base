import { OrganizationWorkforceChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-workforce-change.entity"
import { ValidateOrganizationChangeService } from "@open-base/core/company/organization/domain/services/validate-organization-change.service"
import type { WorkforceMemberValue } from "@open-base/core/company/organization/domain/values/workforce-member.value"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{
  change: Parameters<typeof OrganizationWorkforceChangeEntity.restore>[0]
  /** まだ保存していない雇用や採用を重ねた全従業員。読めなかったときは、その失敗を渡す。 */
  members: ReadonlyArray<WorkforceMemberValue> | Error
}>

type Result =
  | ReturnType<ValidateOrganizationChangeService["validate"]>
  | Readonly<{ kind: "unavailable"; cause: unknown }>

/** 呼び出し側が見込みを重ねた従業員の状態で、変更後の組織が成り立つかを確かめる。 */
export class ValidateOrganizationChange {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Result> {
    const change = OrganizationWorkforceChangeEntity.restore(props.change)

    if (change instanceof Error) {
      return { kind: "invalid", error: change }
    }

    const organization = await new ReadOrganizationUnits(this.c).readSnapshot(change.asOf)

    if (!organization.ok) {
      return { kind: "unavailable", cause: organization.cause }
    }

    if (props.members instanceof Error) {
      return { kind: "unavailable", cause: props.members }
    }

    return new ValidateOrganizationChangeService().validate({
      change,
      organization: organization.snapshot,
      members: props.members,
    })
  }
}
