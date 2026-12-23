import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import {
  CompanyResourceValidationError,
  CompanyForbiddenError,
} from "@open-base/core/company/kernel/domain/errors"
import type { EmploymentActor } from "@open-base/core/company/employment/domain/values/employment-actor.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { EvidenceReference } from "@open-base/core/company/revision/domain/values/evidence-reference.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

const resourceTypes: ReadonlyArray<ResourceRevisionValue["type"]> = ["employment"]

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

export class EmploymentChangeEntity {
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

  static plan(
    action: "create" | "update" | "delete",
    actor: EmploymentActor,
    change: CompanyChangeRequest,
  ) {
    const organizationId = change.resources[0]?.organizationId ?? ""

    if (
      !actor.canAccessOrganization(organizationId) ||
      !(action === "update" ? actor.canUpdateWorkforce() : actor.hasCapability("company:write"))
    ) {
      return new CompanyForbiddenError()
    }

    const command = CompanyChangeValue.create({
      ...change,
      actorAccountId: actor.accountId,
    })

    if (command instanceof CompanyResourceValidationError) {
      return command
    }

    if (!command.matches(action, resourceTypes)) {
      return new CompanyResourceValidationError("invalid_change")
    }

    return new EmploymentChangeEntity({ entry: command })
  }
}
