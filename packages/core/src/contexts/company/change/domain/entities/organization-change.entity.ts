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
  /** 組織を変える資格が無くても、従業員の編集の資格だけで訂正できる種別。 */
  private static readonly basicWorkforceTypes: readonly string[] = [
    "person",
    "employee",
    "employment",
  ]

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
    const identities = new Set<string>()

    const historyBatch = change.resources.some((resource) => {
      const identity = `${resource.type}\u0000${resource.id}`

      if (identities.has(identity)) {
        return true
      }

      identities.add(identity)

      return false
    })

    const command = historyBatch
      ? CompanyChangeValue.createHistoryBatch(props)
      : CompanyChangeValue.create(props)

    if (command instanceof CompanyResourceValidationError) {
      return command
    }

    const targets = new OrganizationChangeValue({
      resourceTypes: change.resources.map((resource) => resource.type),
    })

    const basicWorkforceUpdateOnly = change.resources.every((resource) => {
      if (
        !OrganizationChangeEntity.basicWorkforceTypes.includes(resource.type) ||
        resource.revision <= 1
      ) {
        return false
      }

      if (resource.state === "active") {
        return true
      }

      if (resource.type !== "employment" || !change.evidenceReferences?.length) {
        return false
      }

      const source = change.corrections?.find(
        (correction) =>
          correction.type === resource.type &&
          correction.id === resource.id &&
          correction.revision === resource.revision,
      )

      return (
        source !== undefined &&
        change.resources.some(
          (replacement) =>
            replacement.type === "employment" &&
            replacement.id === resource.id &&
            replacement.state === "active" &&
            replacement.revision > resource.revision &&
            change.corrections?.some(
              (correction) =>
                correction.type === replacement.type &&
                correction.id === replacement.id &&
                correction.revision === replacement.revision &&
                correction.correctsRevision === source.correctsRevision,
            ),
        )
      )
    })

    if (
      !actor.canAccessOrganization(organizationId) ||
      (!targets.canBeAppliedBy(actor) &&
        !(basicWorkforceUpdateOnly && actor.canChangeWorkforce("update")))
    ) {
      return new CompanyForbiddenError()
    }

    return new OrganizationChangeEntity({ entry: command })
  }
}
