import { canWriteCompanyDefinitions } from "@/contexts/company/workforce/domain/policies/can-write-company-definitions.policy"
import type { CompanyResourceType } from "@/contexts/company/ledger/domain/catalogs/company-resource-type.catalog"
import {
  LedgerChangeValue,
  type LedgerChangeInput,
} from "@/contexts/company/ledger/domain/values/ledger-change.value"
import { CompanyResourceValidationError } from "@/contexts/company/ledger/domain/errors"
import type { CompanyActorValue } from "@/contexts/company/workforce/domain/values/company-actor.value"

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

export class DefinitionChangeEntity {
  readonly #entry: LedgerChangeValue
  readonly commandId: string
  readonly organizationId: string

  private constructor(entry: LedgerChangeValue) {
    this.#entry = entry
    this.commandId = entry.commandId
    this.organizationId = entry.organizationId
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
    change: Omit<LedgerChangeInput, "actorAccountId">,
  ) {
    const organizationId = change.resources[0]?.organizationId ?? ""
    if (
      !actor.canAccessOrganization(organizationId) ||
      !canWriteCompanyDefinitions(
        actor,
        change.resources.map((resource) => resource.type),
      )
    ) {
      return "forbidden" as const
    }

    const command = LedgerChangeValue.create({
      ...change,
      actorAccountId: actor.accountId,
    })
    if (command instanceof CompanyResourceValidationError) {
      return command
    }

    if (!command.matches(action, resourceTypes))
      return new CompanyResourceValidationError("invalid_change")
    return new DefinitionChangeEntity(command)
  }
}
