import { CompanyRevisionBatchValue } from "@open-base/core/company/revision/domain/values/company-revision-batch.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import {
  CompanyResourceValidationError,
  CompanyForbiddenError,
} from "@open-base/core/company/kernel/domain/errors"
import { OrganizationChangeValue } from "@open-base/core/company/organization/domain/values/organization-change.value"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { EvidenceReference } from "@open-base/core/company/revision/domain/values/evidence-reference.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

/** 利用者が送った変更。記録する人は、送られた値ではなく認証した主体から決める。 */
type CompanyChangeRequest = Readonly<{
  commandId: string
  expectedRevision: number
  reason: string
  recordedAt: number
  evidenceReferences?: ReadonlyArray<EvidenceReference>
  corrections?: ReadonlyArray<CompanyResourceCorrection>
  resources: ReadonlyArray<CompanyResourceDraft>
}>

type Props = Readonly<{ entry: CompanyChangeValue }>

export class OrganizationChangeEntity {
  readonly #entry: CompanyChangeValue
  readonly commandId: string
  readonly organizationId: string

  private constructor(props: Props) {
    this.#entry = props.entry
    this.commandId = props.entry.commandId
    this.organizationId = props.entry.organizationId
    Object.freeze(this)
  }

  get entry() {
    return this.#entry
  }

  static apply(actor: CompanyActorValue, change: CompanyChangeRequest) {
    const organizationId = change.resources[0]?.organizationId ?? ""
    const props = { ...change, actorAccountId: actor.accountId }
    const batch = new CompanyRevisionBatchValue(change)

    const command = batch.hasRepeatedResource
      ? CompanyChangeValue.createHistoryBatch(props)
      : CompanyChangeValue.create(props)

    if (command instanceof CompanyResourceValidationError) {
      return command
    }

    const targets = new OrganizationChangeValue({
      resourceTypes: change.resources.map((resource) => resource.type),
    })

    if (
      !actor.canAccessOrganization(organizationId) ||
      (!targets.canBeAppliedBy(actor) &&
        !(batch.isBasicWorkforceUpdate && actor.canChangeWorkforce("update")))
    ) {
      return new CompanyForbiddenError()
    }

    return new OrganizationChangeEntity({ entry: command })
  }
}
