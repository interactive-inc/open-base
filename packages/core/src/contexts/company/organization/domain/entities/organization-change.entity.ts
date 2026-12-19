import {
  LedgerChangeValue,
  type LedgerChangeInput,
} from "@/contexts/company/ledger/domain/values/ledger-change.value"
import { CompanyResourceValidationError } from "@/contexts/company/ledger/domain/errors"
import { basicWorkforceResourceTypes } from "@/contexts/company/ledger/domain/catalogs/company-resource-type.catalog"
import { canApplyOrganizationChange } from "@/contexts/company/organization/domain/policies/can-apply-organization-change.policy"
import type { CompanyActorValue } from "@/contexts/company/workforce/domain/values/company-actor.value"

export class OrganizationChangeEntity {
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

  static isValid(value: unknown): value is OrganizationChangeEntity {
    return typeof value === "object" && value !== null && #entry in value
  }

  static apply(actor: CompanyActorValue, change: Omit<LedgerChangeInput, "actorAccountId">) {
    const organizationId = change.resources[0]?.organizationId ?? ""
    const props = { ...change, actorAccountId: actor.accountId }
    const identities = new Set<string>()
    const historyBatch = change.resources.some((resource) => {
      const identity = `${resource.type}\u0000${resource.id}`
      if (identities.has(identity)) return true
      identities.add(identity)
      return false
    })
    const command = historyBatch
      ? LedgerChangeValue.createHistoryBatch(props)
      : LedgerChangeValue.create(props)
    if (command instanceof CompanyResourceValidationError) {
      return command
    }
    const basicWorkforceUpdateOnly = change.resources.every((resource) => {
      if (!basicWorkforceResourceTypes.includes(resource.type) || resource.revision <= 1) {
        return false
      }
      if (resource.state === "active") return true
      if (resource.type !== "employment" || !change.evidenceReferences?.length) return false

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
      (!canApplyOrganizationChange(
        actor,
        change.resources.map((resource) => resource.type),
      ) &&
        !(basicWorkforceUpdateOnly && actor.canUpdateWorkforce()))
    ) {
      return "forbidden" as const
    }

    return new OrganizationChangeEntity(command)
  }
}
