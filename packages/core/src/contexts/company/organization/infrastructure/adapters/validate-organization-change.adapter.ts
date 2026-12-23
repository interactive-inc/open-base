import type { OrganizationWorkforceChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-workforce-change.entity"
import { ValidateOrganizationChangeService } from "@open-base/core/company/organization/domain/services/validate-organization-change.service"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadOrganizationWorkforceSnapshot } from "@open-base/core/company/organization/interface/queries/read-organization-workforce-snapshot"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{ change: OrganizationWorkforceChangeEntity }>

type Result =
  | ReturnType<ValidateOrganizationChangeService["validate"]>
  | Readonly<{ kind: "unavailable"; cause: unknown }>

/** 保存されている組織と従業員の状態を読み直し、変更後の組織が成り立つかを確かめる。 */
export class ValidateOrganizationChangeAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Result> {
    const organization = await new ReadOrganizationUnits(this.c).readSnapshot(props.change.asOf)

    const workforce = await new ReadOrganizationWorkforceSnapshot(this.c).readAllSnapshot(
      props.change.asOf,
    )

    if (!organization.ok) {
      return { kind: "unavailable", cause: organization.cause }
    }

    if (!workforce.ok) {
      return { kind: "unavailable", cause: workforce.cause }
    }

    return new ValidateOrganizationChangeService().validate({
      change: props.change,
      organization: organization.snapshot,
      members: workforce.members,
    })
  }
}
