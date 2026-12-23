import type {
  OrganizationChangeSet,
  ValidateOrganizationChangeResult,
} from "@open-base/core/company/organization/domain/values/organization-change.value"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadOrganizationWorkforceSnapshot } from "@open-base/core/company/organization/interface/queries/read-organization-workforce-snapshot"
import { validateOrganizationChange } from "@open-base/core/company/organization/lib/validate-organization-change"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{
  change: OrganizationChangeSet
}>

/** 保存されている組織と従業員の状態を読み直し、変更後の組織が成り立つかを確かめる。 */
export class ValidateOrganizationChangeAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ValidateOrganizationChangeResult> {
    const organization = await new ReadOrganizationUnits(this.c).readSnapshot(props.change.asOf)

    const workforce = await new ReadOrganizationWorkforceSnapshot(this.c).readAllSnapshot(
      props.change.asOf,
    )

    return validateOrganizationChange({ change: props.change, organization, workforce })
  }
}
