import { canWriteCompanyDefinition } from "@open-base/core/company/workforce/lib/company-definition-access"
import type { CompanyResourceType } from "@open-base/core/company/revision/lib/company-resource-type"
import {
  CompanyChangeValue,
  type CompanyChangeInput,
} from "@open-base/core/company/revision/domain/values/company-change.value"
import {
  CompanyResourceValidationError,
  CompanyForbiddenError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"

const resourceTypes: ReadonlyArray<CompanyResourceType> = [
  "site",
  "workplace",
  "job",
  "position",
  "grade",
  "organizational-office",
  "responsibility",
  "authority-scope",
  "collective-body",
]

type Props = Readonly<{ entry: CompanyChangeValue }>

export class DefinitionChangeEntity {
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

  static isValid(value: unknown): value is DefinitionChangeEntity {
    return typeof value === "object" && value !== null && #entry in value
  }

  static plan(
    action: "create" | "update" | "delete",
    actor: CompanyActorValue,
    change: Omit<CompanyChangeInput, "actorAccountId">,
  ) {
    const organizationId = change.resources[0]?.organizationId ?? ""

    if (
      !actor.canAccessOrganization(organizationId) ||
      !canWriteCompanyDefinition(
        actor,
        change.resources.map((resource) => resource.type),
      )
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

    return new DefinitionChangeEntity({ entry: command })
  }
}
