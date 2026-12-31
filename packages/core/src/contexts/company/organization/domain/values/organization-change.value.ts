import { OrganizationChangeAccessValue } from "@open-base/core/company/workforce/domain/values/organization-change-access.value"
import { type CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

type Props = Readonly<{
  resourceTypes: readonly ResourceRevisionValue["type"][]
}>

export class OrganizationChangeValue {
  readonly resourceTypes

  constructor(props: Props) {
    this.resourceTypes = Object.freeze([...new Set(props.resourceTypes)])
    Object.freeze(this)
  }

  /**
   * 会社全体の変更資格に加え、変更するすべての資源種別の個別権限を要求する。
   * 種別が空、または写像の無い種別を含む場合は拒否する。
   */
  canBeAppliedBy(actor: CompanyActorValue): boolean {
    return new OrganizationChangeAccessValue({ actor }).allows(this.resourceTypes)
  }
}
