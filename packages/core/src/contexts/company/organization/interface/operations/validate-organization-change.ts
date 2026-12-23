import type {
  OrganizationChangeReadPorts,
  OrganizationChangeSet,
  ValidateOrganizationChangeResult,
} from "@open-base/core/company/organization/domain/values/organization-change.value"
import { validateOrganizationChange } from "@open-base/core/company/organization/lib/validate-organization-change"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{
  change: OrganizationChangeSet
  sources: OrganizationChangeReadPorts
}>

/** 呼び出し側が見込みを重ねた組織と従業員の状態で、変更後の組織が成り立つかを確かめる。 */
export class ValidateOrganizationChange {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ValidateOrganizationChangeResult> {
    try {
      const organization = await props.sources.organization.readSnapshot(props.change.asOf)
      const workforce = await props.sources.workforce.readAllSnapshot(props.change.asOf)

      return validateOrganizationChange({ change: props.change, organization, workforce })
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }
}
